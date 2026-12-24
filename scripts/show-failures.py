"""After failed browser tests: prints what was on the page and how long each request took."""
import glob, json, zipfile

for folder in sorted(glob.glob("test-results/*/")):
    print("==", folder)
    for note in glob.glob(folder + "error-context.md"):
        text = open(note, encoding="utf8").read()
        print(text[text.find("# Page snapshot"):][:3000])
    for trace in glob.glob(folder + "trace.zip"):
        with zipfile.ZipFile(trace) as archive:
            for name in archive.namelist():
                for line in archive.read(name).decode("utf8", "ignore").splitlines() if name.endswith((".network", ".trace")) else []:
                    entry = json.loads(line)
                    shot = entry.get("snapshot", {}) if entry.get("type") == "resource-snapshot" else {}
                    if "/api/" in shot.get("request", {}).get("url", "") or "/auth/" in shot.get("request", {}).get("url", ""):
                        print(shot["startedDateTime"][14:23], round(shot["time"]), "ms", shot["request"]["method"], shot["request"]["url"].split("?")[0][-40:], shot["response"]["status"])
                    if entry.get("type") in ("console", "pageError"):
                        print("console:", str(entry.get("text") or entry)[:300])
