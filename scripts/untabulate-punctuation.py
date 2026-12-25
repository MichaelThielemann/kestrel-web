# /// script
# requires-python = ">=3.10"
# dependencies = ["fonttools==4.63.0", "brotli==1.2.0"]
# ///
"""Takes comma, point, colon and semicolon out of the tabular figures (``tnum``) of font files, in place.

Run it on the admin font after replacing its files with a fresh upstream build:

    uv run scripts/untabulate-punctuation.py layers/admin/app/assets/fonts/*.woff2

Digits stay tabular. Files without such a replacement are left byte for byte as they are. The font is under
the SIL Open Font License 1.1 and declares no Reserved Font Name, so a changed file keeps its name.
"""

import sys

from fontTools.ttLib import TTFont

PUNCTUATION = {"period", "comma", "colon", "semicolon"}


def untabulate(path: str) -> int:
    font = TTFont(path, recalcTimestamp=False)
    gsub = font["GSUB"].table
    removed = 0
    for record in gsub.FeatureList.FeatureRecord:
        if record.FeatureTag != "tnum":
            continue
        for index in record.Feature.LookupListIndex:
            for subtable in gsub.LookupList.Lookup[index].SubTable:
                mapping = getattr(subtable, "ExtSubTable", subtable).mapping
                for name in PUNCTUATION & mapping.keys():
                    del mapping[name]
                    removed += 1
    if removed:
        font.save(path)
    return removed


for file in sys.argv[1:]:
    print(f"{file}: {untabulate(file)} replacements removed")
