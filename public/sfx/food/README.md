# Food cut recordings (optional)

The food cutting sounds are synthesized (src/foodaudio.js). To use real recordings instead,
put audio files (.ogg / .mp3 / .wav) in this folder and list them in `manifest.json`:

```json
{
  "butter_entry": ["butter_rip_1.ogg", "butter_rip_2.ogg"],
  "butter_body": ["butter_cut_1.ogg", "butter_cut_2.ogg", "butter_cut_3.ogg"],
  "cheese_body": ["cheese_cut_1.ogg"],
  "snap": ["string_snap_1.ogg"]
}
```

Keys: `<food>_entry`, `<food>_body`, `<food>_after` for food in butter, cheese, cake, wax,
soap, ice, choco; plus `snap`, `plip`, `pop`, `patter`, `boing`, `sizzle`, `flap`, `reveal`.
Each play picks a random file of its key and shifts the pitch +-5%. Keys not listed stay
synthesized. Keep 3-4 variations per key and keep them short (body sounds ~0.15-0.3 s).
Check the licence of anything you download (CC0 is simplest).
