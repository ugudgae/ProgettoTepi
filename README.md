# Parcheggio concorrente — laboratorio didattico

Sito statico italiano per studiare concorrenza, semafori e mutex attraverso un parcheggio multipiano.

## Avvio del sito

```sh
pnpm install
pnpm dev
```

## Sorgenti C

- `public/code/parcheggio_win32.c`: API Windows/Win32, derivata e corretta dal sorgente allegato.
- `public/code/parcheggio_pthread.c`: versione POSIX compilabile su Linux/macOS.

Compilazione POSIX:

```sh
gcc -std=c11 -Wall -Wextra -Wpedantic -Werror -O2 -pthread public/code/parcheggio_pthread.c -o parcheggio
./parcheggio
```

La sezione interattiva del sito è un simulatore JavaScript della stessa logica (non un compilatore C nel browser). I sorgenti C sono separati, scaricabili e compilabili nativamente.
