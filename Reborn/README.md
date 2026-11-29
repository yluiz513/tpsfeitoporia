# Operation Neon — Reborn

Base nova em Python, separada do código antigo. O branch original `main` não foi alterado; esta versão vive no branch `operation-neon-reborn`, dentro de `Reborn/`.

## Stack
- Jogo 3D: Python + Panda3D
- Menus: HTML, CSS e JavaScript em `ui/`
- Câmera: arquitetura híbrida FPS/TPS (tecla V)
- Assets: modelos externos serão adicionados depois de verificar licença e compatibilidade.

## Instalação
```bash
python -m pip install -r requirements.txt
python main.py
```

## Arsenal conhecido
- MX15 — arma do projeto original.
- XR-16 — arma do projeto original.
- Mamute — arma lembrada e recuperada para o catálogo.
- Skorp — nova submetralhadora compacta, cadência muito alta, recuo forte e carregador menor.

Os nomes foram preservados; números de dano, cadência e comportamento são provisórios até recuperarmos os dados antigos.

## Próximas etapas
1. Recuperar scripts, atributos e modelos do jogo anterior.
2. Integrar lobby HTML ao cliente Python.
3. Importar modelos 3D externos com licenças verificadas.
4. Implementar animações, tiro, recarga, mira, colisão e bots.
