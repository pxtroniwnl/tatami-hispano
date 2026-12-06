# Tatami Hispano

Módulo de Synthetiq Player (contrato V3) para el catálogo de **JKAnime**: búsqueda, ficha,
episodios y HLS en español (sub o latino, según lo que tenga la fuente).

## Instalar

La app solo acepta repositorios, no ZIP sueltos:

1. Ajustes → Contenido y fuentes → Avanzado → **+** (Module repositories).
2. Pegá `https://raw.githubusercontent.com/pxtroniwnl/tatami-hispano/main/repository.json`
3. Instalá "Tatami Hispano" y activalo.

## Construir y verificar

```bash
node --check tatami-hispano/index.js   # sintaxis
node tools/verify.mjs                  # prueba real contra JKAnime (búsqueda, ficha, episodios, HLS)
python3 tools/package.py 0.1.2 3       # genera el ZIP del módulo y el bundle, imprime los sha256
```

`sha256` actual: `a26f0d62763ecfeeeb2e107d761e9500df9e821848d1a183feb27e2779727e13`

## Qué cubre y qué no

- Cubre **solo lo que tiene JKAnime**, en el idioma que JKAnime tenga (Berserk 1997 está
  subtitulado, no doblado al latino).
- Reproduce por la ruta HLS propia de JKAnime. Los servidores externos del sitio (VOE,
  Filemoon, Mega, Mediafire) no están implementados.
- Series largas que muestran `Episodios: 0` (One Piece, Detective Conan) se cuentan con
  sondas HEAD al abrir la ficha; la primera vez tarda un par de segundos y queda cacheado.
- Los tokens del HLS vencen: se resuelven de nuevo en cada reproducción.

## Testing

- `node tools/verify.mjs`: checks contra el sitio real. Todos pasan (Berserk 1 y 25 con
  descarga del primer segmento, película, One Piece con 1180 episodios, Inicio con últimos episodios, y rechazo de Dub en
  un título sin doblaje).
- Tester oficial (`kas021/synthetiq-module-tester`): `PASS`, `PLAYBACK_UNVERIFIED` (ese
  tester no ejecuta código ni prueba reproducción; lo de arriba sí descarga bytes reales).
- Importación y reproducción dentro de la app: **sin verificar** (hace falta el dispositivo).
