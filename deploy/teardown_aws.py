"""Tear down the production AWS resources (instance, Elastic IP, security group, key pair).

Run after the event to stop charges: python deploy/teardown_aws.py
"""
import json
from pathlib import Path

import boto3

REGION = "ap-southeast-1"
KEY_NAME = "xmas-prod-2026"
ROOT = Path(__file__).resolve().parent.parent
STATE_FILE = ROOT / "deploy" / ".aws-state.json"


def main() -> None:
    ec2 = boto3.client("ec2", region_name=REGION)
    state = json.loads(STATE_FILE.read_text(encoding="utf-8")) if STATE_FILE.exists() else {}

    instance_id = state.get("instance_id")
    if instance_id:
        try:
            ec2.terminate_instances(InstanceIds=[instance_id])
            ec2.get_waiter("instance_terminated").wait(InstanceIds=[instance_id], WaiterConfig={"Delay": 5, "MaxAttempts": 60})
            print("[ec2] terminated", instance_id)
        except Exception as err:  # already gone
            print("[ec2] skip", err)
    allocation_id = state.get("allocation_id")
    if allocation_id:
        try:
            ec2.release_address(AllocationId=allocation_id)
            print("[eip] released", allocation_id)
        except Exception as err:
            print("[eip] skip", err)
    sg_id = state.get("security_group_id")
    if sg_id:
        try:
            ec2.delete_security_group(GroupId=sg_id)
            print("[sg] deleted", sg_id)
        except Exception as err:
            print("[sg] skip", err)
    try:
        ec2.delete_key_pair(KeyName=KEY_NAME)
        print("[key] deleted (local .pem kept)")
    except Exception as err:
        print("[key] skip", err)
    STATE_FILE.unlink(missing_ok=True)
    print("done")


if __name__ == "__main__":
    main()
