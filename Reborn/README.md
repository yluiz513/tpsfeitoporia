# Operation Neon — Reborn

Base em Python/Panda3D, separada do jogo original. O trabalho desta versão fica na branch `operation-neon-reborn`; a branch `main` não deve ser alterada.

## Stack
- Jogo 3D: Python + Panda3D
- Importação de modelos: GLB/glTF com `panda3d-gltf`
- Menus: HTML, CSS e JavaScript em `ui/`
- Câmera: arquitetura híbrida FPS/TPS (tecla V)

## Instalação
Na pasta `Reborn`, com o ambiente virtual ativado:

```bash
python -m pip install -r requirements.txt
python main.py
```

## Modelos de armas
Os modelos ficam no diretório `Armas/` na raiz do repositório. O código também procura em `Reborn/assets/models/weapons/` como alternativa.

Modelos reconhecidos nesta primeira integração:
- Breaker
- Kai-9
- MX15
- Revolver
- V12
- Viper-9
- XR-16
- Arma misteriosa (arquivo original: `Alguma arma ai.glb`)

O mostruário organiza os modelos em duas fileiras. Use as teclas 1 a 8 para destacar uma arma. Esta etapa integra os modelos visuais; tiro, recarga, dano, animações e arma presa às mãos do personagem ainda serão implementados separadamente.

## Observações
- Mamute ainda não tem um arquivo GLB nesta pasta.
- O arquivo `Alguma arma ai.glb` foi mantido com nome provisório até identificarmos o modelo.
- Os tamanhos são normalizados automaticamente para o mostruário; a orientação final poderá precisar de ajuste após conferir os modelos no jogo.
