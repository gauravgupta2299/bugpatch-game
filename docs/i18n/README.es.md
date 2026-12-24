<div align="center">

<img src="../img/logo.png" width="96" alt="Patch, la mariquita de bugpatch">

# bugpatch

**Un pequeño juego de vuelo infinito para los minutos en que tu agente de programación está ocupado, o las horas en que se te acabaron los tokens.**

[English](../../README.md) · **Español** · [简体中文](README.zh-CN.md) · [हिन्दी](README.hi.md) · [日本語](README.ja.md)

</div>

> Resumen traducido. El [README en inglés](../../README.md) es la referencia completa y la más actualizada.

El trabajo real de tu agente (Claude Code, Codex, Antigravity, Aider, OpenCode…) hace crecer un jardín de píxeles: cada prompt planta una semilla, las ediciones la riegan, los tests que pasan traen sol y los commits la hacen florecer. Mientras esperas, vuela con una libélula, un colibrí o un murciélago sobre ese jardín. Cuando tu agente termina o te necesita, el juego se pausa y te avisa. Cuando llegas al límite de uso, cae la noche con una cuenta atrás hasta el amanecer.

Funciona en tu terminal (cualquiera, también por SSH y en tmux) o en el navegador. Sin dependencias, una sola petición de red (una vez al día comprueba si hay versión nueva; se desactiva con `bugpatch config updateCheck off`), y solo *lee* los registros de tu agente.

## Instalar

Necesitas Node.js 18 o más reciente.

```sh
npx bugpatch          # probarlo sin instalar nada
npm i -g bugpatch     # instalarlo
bugpatch setup        # recomendado para todos los agentes (bugpatch lo ofrece la primera vez): hooks, statusline y una tecla
```

## Usarlo

```sh
bugpatch              # el jardín
bugpatch play         # directo a una partida (--daily: la carrera del día)
bugpatch web          # jugar en el navegador
bugpatch pane         # abrirlo en un panel al lado de tu agente (tmux / Zellij)
bugpatch help         # todos los comandos
```

**Teclas:** flechas / WASD / hjkl para volar · espacio: habilidad · `p` pausa · `m` sonido · `M` música · `q` salir.

Desinstalar los hooks: `bugpatch hooks remove` (restaura tus archivos exactamente como estaban).

Licencia Apache-2.0.
