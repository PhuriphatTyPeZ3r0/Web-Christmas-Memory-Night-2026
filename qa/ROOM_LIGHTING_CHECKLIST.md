# Room-Lighting & TCL 40S5K_N QA Checklist (manual, in the real room)

Run once on the actual TV before the event. `scripts/tv_adb_deploy.ps1 -TvIp <ip>:5555 -ServerUrl "http://<pc-ip>:8080/tv-stage/?room=XMAS26" -Mode all`

## Lighting (lamp on the right, tree on the left, red-white backdrop)
- [ ] Right-hand lamp causes no direct glare on the screen at the seating position; if it does, lower TV brightness before dimming the lamp.
- [ ] Aurora backdrop navy does not wash out to grey under the lamp (check the lobby scene).
- [ ] Ice-slab text (`#F7FBFF` on navy) is readable from 3 m on every scene, including the costume checklist and gift reveal.
- [ ] Red-white backdrop reflection on the glossy screen does not obscure the crimson seals / penalty wheel slices.
- [ ] Tree fairy lights (left) and the pre-baked gold lights do not read as one confusing cluster.

## Performance (Mali-G31, 1 GB)
- [ ] `-Mode profile`: no `lowmemorykiller` kills; WebView PSS stays under ~180 MB.
- [ ] Scene pan lobby -> memory looks smooth (no visible stutter); `gfxinfo` janky frames < 10%.
- [ ] 30 minutes of looping scenes without the page reloading or going blank.

## Network
- [ ] Switch the TV's Wi-Fi off for 10 s: the aurora stage keeps running with the reconnect pill, no blank screen.
- [ ] After reconnect, any scene change made by the host in the meantime appears without a manual refresh.

## Consent / privacy on the real screen
- [ ] A photo that was saved but not sent never shows on the TV wall or `/archive`.
- [ ] Costume scores stay hidden until the host presses Reveal.
- [ ] Every Memory Wall card shows the author's name.
