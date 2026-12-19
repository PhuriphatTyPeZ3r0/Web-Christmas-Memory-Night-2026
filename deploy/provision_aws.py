"""Provision the production EC2 host for "คืนแห่งความทรงจำ" (single t3.small + Elastic IP).

Idempotent: re-running reuses existing instance / EIP / security group when found.
State is written to deploy/.aws-state.json; the SSH private key is written OUTSIDE the
project (default %LOCALAPPDATA%/xmas-deploy/xmas-prod.pem) so it never syncs to Drive.

Usage: python deploy/provision_aws.py
"""
import json
import os
import stat
import time
import urllib.request
from pathlib import Path

import boto3

REGION = "ap-southeast-1"
INSTANCE_TYPE = "t3.small"
KEY_NAME = "xmas-prod-2026"
SG_NAME = "xmas-prod-sg"
TAG_NAME = "xmas-prod"
ROOT = Path(__file__).resolve().parent.parent
STATE_FILE = ROOT / "deploy" / ".aws-state.json"
KEY_DIR = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "xmas-deploy"
KEY_FILE = KEY_DIR / f"{KEY_NAME}.pem"


def save_state(state: dict) -> None:
    STATE_FILE.write_text(json.dumps(state, indent=2), encoding="utf-8")


def my_public_ip() -> str:
    return urllib.request.urlopen("https://checkip.amazonaws.com", timeout=10).read().decode().strip()


def main() -> None:
    ec2 = boto3.client("ec2", region_name=REGION)
    state = json.loads(STATE_FILE.read_text(encoding="utf-8")) if STATE_FILE.exists() else {}

    vpcs = ec2.describe_vpcs(Filters=[{"Name": "is-default", "Values": ["true"]}])["Vpcs"]
    vpc_id = vpcs[0]["VpcId"]

    # 1. Key pair (private key kept locally, outside Google Drive)
    if KEY_NAME not in [k["KeyName"] for k in ec2.describe_key_pairs()["KeyPairs"]]:
        kp = ec2.create_key_pair(KeyName=KEY_NAME)
        KEY_DIR.mkdir(parents=True, exist_ok=True)
        KEY_FILE.write_text(kp["KeyMaterial"], encoding="utf-8")
        os.chmod(KEY_FILE, stat.S_IRUSR | stat.S_IWUSR)
        print(f"[key] created {KEY_NAME} -> {KEY_FILE}")
    else:
        print(f"[key] reuse {KEY_NAME}")

    # 2. Security group (SSH from current admin IP only; HTTP/HTTPS public)
    sgs = ec2.describe_security_groups(
        Filters=[{"Name": "group-name", "Values": [SG_NAME]}, {"Name": "vpc-id", "Values": [vpc_id]}]
    )["SecurityGroups"]
    if sgs:
        sg_id = sgs[0]["GroupId"]
        print(f"[sg] reuse {sg_id}")
    else:
        sg = ec2.create_security_group(GroupName=SG_NAME, Description="XMAS26 production (80/443 public, 22 admin IP)", VpcId=vpc_id)
        sg_id = sg["GroupId"]
        ip = my_public_ip()
        ec2.authorize_security_group_ingress(
            GroupId=sg_id,
            IpPermissions=[
                {"IpProtocol": "tcp", "FromPort": 80, "ToPort": 80, "IpRanges": [{"CidrIp": "0.0.0.0/0"}]},
                {"IpProtocol": "tcp", "FromPort": 443, "ToPort": 443, "IpRanges": [{"CidrIp": "0.0.0.0/0"}]},
                {"IpProtocol": "tcp", "FromPort": 22, "ToPort": 22, "IpRanges": [{"CidrIp": f"{ip}/32"}]},
            ],
        )
        print(f"[sg] created {sg_id} (SSH allowed from {ip}/32)")

    # 3. Instance
    existing = ec2.describe_instances(
        Filters=[{"Name": "tag:Name", "Values": [TAG_NAME]}, {"Name": "instance-state-name", "Values": ["pending", "running", "stopping", "stopped"]}]
    )["Reservations"]
    if state.get("instance_id") and existing:
        instance_id = state["instance_id"]
        print(f"[ec2] reuse {instance_id}")
    elif existing:
        instance_id = existing[0]["Instances"][0]["InstanceId"]
        print(f"[ec2] reuse {instance_id}")
    else:
        ami = "ami-06244bfa503d00e42"
        imgs = ec2.describe_images(Owners=["099720109477"], Filters=[{"Name": "name", "Values": ["ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-*"]}])["Images"]
        imgs.sort(key=lambda x: x["CreationDate"])
        ami = imgs[-1]["ImageId"]
        resp = ec2.run_instances(
            ImageId=ami,
            InstanceType=INSTANCE_TYPE,
            MinCount=1,
            MaxCount=1,
            KeyName=KEY_NAME,
            SecurityGroupIds=[sg_id],
            BlockDeviceMappings=[{"DeviceName": "/dev/sda1", "Ebs": {"VolumeSize": 20, "VolumeType": "gp3", "DeleteOnTermination": True}}],
            TagSpecifications=[{"ResourceType": "instance", "Tags": [{"Key": "Name", "Value": TAG_NAME}]}],
        )
        instance_id = resp["Instances"][0]["InstanceId"]
        print(f"[ec2] launched {instance_id} ({INSTANCE_TYPE}, {ami})")

    # 3b. Wait until the instance is running (EIP association requires a running instance)
    ec2.get_waiter("instance_running").wait(InstanceIds=[instance_id], WaiterConfig={"Delay": 5, "MaxAttempts": 60})

    # 4. Elastic IP
    addrs = ec2.describe_addresses()["Addresses"]
    eip = next((a for a in addrs if a.get("InstanceId") == instance_id), None)
    if eip is None:
        free = next((a for a in addrs if not a.get("InstanceId") and not a.get("AssociationId")), None)
        if free:
            eip = free
            ec2.associate_address(AllocationId=eip["AllocationId"], InstanceId=instance_id)
        else:
            alloc = ec2.allocate_address(Domain="vpc", TagSpecifications=[{"ResourceType": "elastic-ip", "Tags": [{"Key": "Name", "Value": TAG_NAME}]}])
            allocation_id = alloc["AllocationId"]
            ec2.associate_address(AllocationId=allocation_id, InstanceId=instance_id)
            eip = ec2.describe_addresses(AllocationIds=[allocation_id])["Addresses"][0]
        print("[eip] associated", eip["PublicIp"])

    state = {
        "region": REGION,
        "instance_id": instance_id,
        "security_group_id": sg_id,
        "allocation_id": eip["AllocationId"],
        "public_ip": eip["PublicIp"],
        "key_file": str(KEY_FILE),
        "site_domain": f"xmas.{eip['PublicIp'].replace('.', '-')}.sslip.io",
    }
    save_state(state)
    print("[state]", json.dumps(state, indent=2))

    ec2.get_waiter("instance_status_ok").wait(InstanceIds=[instance_id], WaiterConfig={"Delay": 5, "MaxAttempts": 60})
    print("[ec2] running and status ok")


if __name__ == "__main__":
    main()
