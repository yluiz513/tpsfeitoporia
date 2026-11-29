from pathlib import Path
from urllib.request import Request, urlopen

# Free rigged soldier models by vinish.dev — CC BY 4.0.
# Source: https://vinish.dev/free-3d-models/soldiers
BASE_URL = "https://vinish-models.pages.dev/soldiers/"
DESTINATION = Path(__file__).resolve().parent / "assets" / "models" / "characters"

MODELS = {
    "infantry-soldier.glb": "infantry-soldier.glb",
    "winter-soldier.glb": "winter-soldier.glb",
    "desert-soldier.glb": "desert-soldier.glb",
    "combat-medic.glb": "combat-medic.glb",
    "tank-crewman.glb": "tank-crewman.glb",
    "military-pilot.glb": "military-pilot.glb",
    "radio-operator.glb": "radio-operator.glb",
    "field-officer.glb": "field-officer.glb",
    "paratrooper.glb": "paratrooper.glb",
    "jungle-scout.glb": "jungle-scout.glb",
    "navy-sailor.glb": "navy-sailor.glb",
    "combat-engineer.glb": "combat-engineer.glb",
}

def main():
    DESTINATION.mkdir(parents=True, exist_ok=True)
    for filename, remote_name in MODELS.items():
        target = DESTINATION / filename
        if target.exists() and target.stat().st_size > 50_000:
            print(f"[OK] Já existe: {filename}")
            continue
        url = BASE_URL + remote_name
        print(f"[DOWNLOAD] {filename}")
        request = Request(url, headers={"User-Agent": "Operation-Neon-Asset-Setup/1.0"})
        try:
            with urlopen(request, timeout=45) as response, target.open("wb") as output:
                output.write(response.read())
            if target.stat().st_size < 50_000:
                target.unlink(missing_ok=True)
                raise RuntimeError("arquivo recebido parece incompleto")
            print(f"[OK] {filename} ({target.stat().st_size // 1024} KB)")
        except Exception as error:
            target.unlink(missing_ok=True)
            print(f"[ERRO] {filename}: {error}")
    print("\nModelos salvos em:", DESTINATION)

if __name__ == "__main__":
    main()
