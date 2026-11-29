from pathlib import Path


RANKS = {
    "bronze": ("BRONZE", "#bb8055", '<path d="M50 24 56 39 72 40 60 51 64 67 50 58 36 67 40 51 28 40 44 39z"/>'),
    "ferro": ("FERRO", "#b8c5c8", '<path d="M50 25 72 38 66 64 50 75 34 64 28 38z"/><path d="M39 42h22M37 50h26M40 58h20" fill="none" stroke="#17232b" stroke-width="4"/>'),
    "ouro": ("OURO", "#ffd15a", '<path d="M50 23 57 42 78 43 62 56 68 76 50 64 32 76 38 56 22 43 43 42z"/><circle cx="50" cy="50" r="7" fill="#fff1b0"/>'),
    "platina": ("PLATINA", "#c5e0e7", '<path d="m50 21 28 29-28 29-28-29z"/><path d="m50 33 16 17-16 17-16-17z" fill="#4a8295"/>'),
    "diamante": ("DIAMANTE", "#6bd9f4", '<path d="M25 38 37 25h26l12 13-25 39z"/><path d="m25 38 25 8 25-8M37 25l13 21 13-21M50 46v31" fill="none" stroke="#d7fbff" stroke-width="3"/>'),
    "mestre": ("MESTRE", "#c5a9ff", '<path d="M50 23 57 41 76 34 68 52 82 64 61 63 50 80 39 63 18 64 32 52 24 34 43 41z"/><circle cx="50" cy="52" r="8" fill="#fff"/>'),
    "profissional": ("PROFISSIONAL", "#ff8fc7", '<path d="m23 64 8-34 19 18 19-18 8 34z"/><path d="M29 70h42M31 39l-8-12m46 12 8-12M50 23V13" fill="none" stroke="#fff1fa" stroke-width="4"/><circle cx="23" cy="25" r="4"/><circle cx="77" cy="25" r="4"/><circle cx="50" cy="12" r="5"/>'),
}


def render(name: str, color: str, emblem: str) -> str:
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" role="img" aria-labelledby="title">
  <title id="title">{name} rank insignia</title>
  <defs>
    <linearGradient id="metal" x1="0" y1="0" x2="1" y2="1">
      <stop stop-color="#f8ffff"/>
      <stop offset=".45" stop-color="{color}"/>
      <stop offset="1" stop-color="#27343d"/>
    </linearGradient>
    <filter id="glow" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="3" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
  </defs>
  <path d="M50 5 88 23v31c0 20-15 33-38 41C27 87 12 74 12 54V23z" fill="#111c24" stroke="url(#metal)" stroke-width="4"/>
  <path d="M50 13 80 27v27c0 15-11 26-30 34-19-8-30-19-30-34V27z" fill="#263741" stroke="{color}" stroke-opacity=".7" stroke-width="2"/>
  <g fill="url(#metal)" filter="url(#glow)">{emblem}</g>
  <path d="M28 82h44" stroke="{color}" stroke-width="2" opacity=".8"/>
</svg>'''


def main() -> None:
    output = Path(__file__).resolve().parent / "assets" / "ranks"
    output.mkdir(parents=True, exist_ok=True)
    for key, (name, color, emblem) in RANKS.items():
        (output / f"{key}.svg").write_text(render(name, color, emblem), encoding="utf-8")
    print(f"Generated {len(RANKS)} rank icons in {output}")


if __name__ == "__main__":
    main()
