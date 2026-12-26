# Media fixtures

`sample.mov` is an original silent H.264 QuickTime clip made for these tests: a light rectangle moving over a green canvas, 160 × 90 pixels, approximately 1.5 seconds.

It was recorded locally with a browser canvas/MediaRecorder and remuxed with macOS `avconvert --preset PresetPassthrough`. It contains no external footage, audio or personal metadata. It exercises real MOV playback rather than renaming an MP4 file. Test runs use the checked-in clip and do not require avconvert or an encoder.
