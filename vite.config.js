import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(process.cwd(), 'index.html'),
        sistema: resolve(process.cwd(), 'sistema/index.html'),
        raceCondition: resolve(process.cwd(), 'race-condition/index.html'),
        sincronizzazione: resolve(process.cwd(), 'sincronizzazione/index.html'),
        codice: resolve(process.cwd(), 'codice/index.html'),
        simulatore: resolve(process.cwd(), 'simulatore/index.html'),
        educazioneCivica: resolve(process.cwd(), 'educazione-civica/index.html'),
        verifica: resolve(process.cwd(), 'verifica/index.html'),
        promptAi: resolve(process.cwd(), 'prompt-ai/index.html'),
      },
    },
  },
});
