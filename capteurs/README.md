# Le décodeur de « Autour de toi »

`rtl433.js` et `rtl433.wasm` : [rtl_433](https://github.com/merbanan/rtl_433) 25.12, compilé pour le navigateur avec Emscripten. Licence GPL-2.0-or-later (`COPYING`). Ses fichiers ne sont pas modifiés, `ecoute.c` les inclut. Pour le refaire, à côté du dépôt rtl_433 (dossier `src`) :

    for f in src/src/*.c src/src/devices/*.c ecoute.c; do case $f in */rtl_433.c|*/compat_paths.c|*/getopt*) continue;; esac; emcc -Oz -DNDEBUG -w -Isrc/include -Isrc/src -c $f -o o/$(basename $f .c).o; done
    emcc -Oz o/*.o -o rtl433.js -sMODULARIZE -sEXPORT_NAME=RTL433 -sENVIRONMENT=worker,node -sALLOW_MEMORY_GROWTH -sEXPORTED_FUNCTIONS=_ec_debut,_ec_bloc,_malloc -sEXPORTED_RUNTIME_METHODS=HEAPU8 -sSTACK_SIZE=1MB
