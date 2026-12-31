# Motor, karburátory a brzdy ve 3D

Interaktivní web: řadový čtyřválec, sedm karburátorů (Weber DCOE, IDF, DGV, IDA 3C, SU, Holley, Jikov) a kotoučová brzda. Vše modelované v kódu nad [Three.js](https://threejs.org/), bez buildu.

## Spuštění

```bash
python3 -m http.server 8000
```

Pak otevřete http://localhost:8000.

## Soubory

- `js/kit.js`: materiály, geometrie, 3D prohlížeč
- `js/engine.js`, `js/extras.js`, `js/carbs.js`, `js/brake.js`: modely (motor, výfuk a zapalování, karburátory, brzda)
- `js/fx.js`: plameny, jiskry, zvuk a výpočet předstihu
- `js/main.js`: ovládání stránky
