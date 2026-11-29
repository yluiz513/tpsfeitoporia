# Primeira leva de armas — Operation Neon

Esta etapa cria quatro modelos 3D procedurais de baixo polígono com primitivas do Panda3D. São meshes de protótipo, não modelos finais artísticos. Não usam partículas, auras, raios ou efeitos especiais.

## Armas
- **Viper-9:** submetralhadora compacta evolutiva; atributos de combate ainda aguardam balanceamento.
- **XR-16:** rifle de assalto; atributos de combate ainda aguardam balanceamento.
- **Breaker:** sniper de longo alcance; atributos de combate ainda aguardam balanceamento.
- **Mamute:** metralhadora com carregador de 60 munições e propriedade de quebrar gelo em 10 segundos. O restante do balanceamento ainda será definido.

## Teste
Instale Panda3D com `python -m pip install -r requirements.txt` e execute `python main.py`. As teclas 1–4 selecionam a arma no HUD. WASD movimenta, V alterna FPS/TPS e ESC fecha.

## Limitações desta etapa
- Modelos montados com caixas simples para validar escala e silhueta.
- Ainda não há animação de recarga, disparo, mira, recoil ou dano.
- A seleção atualiza o HUD; a próxima etapa liga a arma selecionada ao sistema de combate e à mão/câmera do jogador.
- O projeto não foi executado neste ambiente; testar no dispositivo/PC antes de considerar validado.
