import json
from pathlib import Path


DATA_FILE = Path(__file__).parent.parent / "data" / "sample_data.json"


def load_data():
    with DATA_FILE.open(encoding="utf-8") as data_file:
        return json.load(data_file)
