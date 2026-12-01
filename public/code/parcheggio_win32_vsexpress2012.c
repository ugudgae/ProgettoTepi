/*
 * PARCHEGGIO CONCORRENTE - variante Win32 per Visual C++ Express 2012
 *
 * Compilazione dal Developer Command Prompt di VS 2012:
 *   cl /TC /W4 /O2 parcheggio_win32_vsexpress2012.c
 *
 * In un progetto Win32 Console, imposta per questo file:
 * C/C++ > Precompiled Headers > Not Using Precompiled Headers.
 *
 * Il sorgente usa sintassi C ANSI C89 e API Win32 disponibili in Windows XP
 * e successivi. Non usa /std:c11, for con dichiarazioni C99 o GetTickCount64.
 * GetTickCount torna a zero dopo circa 49,7 giorni; la differenza DWORD resta
 * corretta per intervalli di simulazione inferiori a tale durata.
 */
#ifndef _WIN32_WINNT
#define _WIN32_WINNT 0x0501
#endif
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <stdio.h>
#include <stdlib.h>

#define POSTI_TOTALI 50
#define POSTI_STANDARD 35
#define POSTI_ACCESSIBILI 5
#define POSTI_VIP 10
#define VEICOLI_PER_FLUSSO 10
#define NUM_FLUSSI 2
#define NUM_VEICOLI (VEICOLI_PER_FLUSSO * NUM_FLUSSI)

typedef enum {
    AUTO_STANDARD = 0,
    MOTO = 1,
    AUTO_ACCESSIBILE = 2,
    AUTO_VIP = 3
} TipoVeicolo;

typedef struct {
    int id;
    TipoVeicolo tipo;
    DWORD inizio_attesa_ms;
} Veicolo;

typedef struct {
    int primo_id;
    DWORD ritardo_ms;
} ConfigFlusso;

typedef struct {
    int liberi_standard;
    int liberi_accessibili;
    int liberi_vip;
    int in_attesa;
    int totale_ammessi;
    int picco_occupazione;
    int errori_esecuzione;
    double somma_tempi_attesa;
    double stalli_secondi_occupati;
    DWORD ultimo_aggiornamento_ms;
} Parcheggio;

static Parcheggio parcheggio = {
    POSTI_STANDARD, POSTI_ACCESSIBILI, POSTI_VIP,
    0, 0, 0, 0, 0.0, 0.0, 0
};
static CRITICAL_SECTION mutex_pannello;
static HANDLE sem_standard = NULL;
static HANDLE sem_accessibili = NULL;
static HANDLE sem_vip = NULL;
static HANDLE thread_veicolo[NUM_VEICOLI];
static BOOL thread_veicolo_creato[NUM_VEICOLI];
static DWORD inizio_simulazione_ms;

static const char *nome_tipo(TipoVeicolo tipo)
{
    switch (tipo) {
    case AUTO_STANDARD: return "standard";
    case MOTO: return "moto (posto standard)";
    case AUTO_ACCESSIBILE: return "accessibile";
    case AUTO_VIP: return "VIP";
    }
    return "sconosciuto";
}

static HANDLE semaforo_per(TipoVeicolo tipo)
{
    if (tipo == AUTO_ACCESSIBILE) return sem_accessibili;
    if (tipo == AUTO_VIP) return sem_vip;
    return sem_standard;
}

static int *posti_per(TipoVeicolo tipo)
{
    if (tipo == AUTO_ACCESSIBILE) return &parcheggio.liberi_accessibili;
    if (tipo == AUTO_VIP) return &parcheggio.liberi_vip;
    return &parcheggio.liberi_standard;
}

static int occupati_totali(void)
{
    return POSTI_TOTALI - parcheggio.liberi_standard
                         - parcheggio.liberi_accessibili
                         - parcheggio.liberi_vip;
}

/* Integra stalli per secondi prima di ogni variazione della capienza. */
static void integra_occupazione(void)
{
    DWORD adesso;
    DWORD trascorso_ms;

    adesso = GetTickCount();
    trascorso_ms = adesso - parcheggio.ultimo_aggiornamento_ms;
    parcheggio.stalli_secondi_occupati +=
        (double)occupati_totali() * ((double)trascorso_ms / 1000.0);
    parcheggio.ultimo_aggiornamento_ms = adesso;
}

static void registra_errore(void)
{
    EnterCriticalSection(&mutex_pannello);
    parcheggio.errori_esecuzione++;
    LeaveCriticalSection(&mutex_pannello);
}

static DWORD WINAPI gestisci_veicolo(LPVOID arg)
{
    Veicolo *veicolo;
    HANDLE semaforo;
    DWORD esito;
    DWORD fine_attesa_ms;
    double tempo_attesa;
    int in_coda;
    int liberi_standard;
    int liberi_accessibili;
    int liberi_vip;
    int occupati;

    veicolo = (Veicolo *)arg;
    if (veicolo == NULL) {
        registra_errore();
        return 1;
    }
    semaforo = semaforo_per(veicolo->tipo);
    veicolo->inizio_attesa_ms = GetTickCount();

    EnterCriticalSection(&mutex_pannello);
    parcheggio.in_attesa++;
    in_coda = parcheggio.in_attesa;
    LeaveCriticalSection(&mutex_pannello);
    printf("[Ingresso] Veicolo %02d (%s) in coda; in attesa: %d\n",
           veicolo->id, nome_tipo(veicolo->tipo), in_coda);

    esito = WaitForSingleObject(semaforo, INFINITE);
    if (esito != WAIT_OBJECT_0) {
        EnterCriticalSection(&mutex_pannello);
        parcheggio.in_attesa--;
        parcheggio.errori_esecuzione++;
        LeaveCriticalSection(&mutex_pannello);
        fprintf(stderr, "WaitForSingleObject fallita per veicolo %d\n", veicolo->id);
        free(veicolo);
        return 1;
    }

    fine_attesa_ms = GetTickCount();
    tempo_attesa = (double)(DWORD)(fine_attesa_ms - veicolo->inizio_attesa_ms) / 1000.0;
    EnterCriticalSection(&mutex_pannello);
    integra_occupazione();
    parcheggio.in_attesa--;
    (*posti_per(veicolo->tipo))--;
    parcheggio.totale_ammessi++;
    parcheggio.somma_tempi_attesa += tempo_attesa;
    occupati = occupati_totali();
    if (occupati > parcheggio.picco_occupazione) {
        parcheggio.picco_occupazione = occupati;
    }
    liberi_standard = parcheggio.liberi_standard;
    liberi_accessibili = parcheggio.liberi_accessibili;
    liberi_vip = parcheggio.liberi_vip;
    LeaveCriticalSection(&mutex_pannello);

    printf("[PARCHEGGIO] Veicolo %02d (%s). Liberi: standard=%d, accessibili=%d, VIP=%d\n",
           veicolo->id, nome_tipo(veicolo->tipo), liberi_standard,
           liberi_accessibili, liberi_vip);

    Sleep((DWORD)(1500 + (veicolo->id % 4) * 500));

    EnterCriticalSection(&mutex_pannello);
    integra_occupazione();
    (*posti_per(veicolo->tipo))++;
    liberi_standard = parcheggio.liberi_standard;
    liberi_accessibili = parcheggio.liberi_accessibili;
    liberi_vip = parcheggio.liberi_vip;
    LeaveCriticalSection(&mutex_pannello);
    printf("[Uscita] Veicolo %02d. Liberi: standard=%d, accessibili=%d, VIP=%d\n",
           veicolo->id, liberi_standard, liberi_accessibili, liberi_vip);

    if (!ReleaseSemaphore(semaforo, 1, NULL)) {
        fprintf(stderr, "ReleaseSemaphore fallita per veicolo %d (errore %lu)\n",
                veicolo->id, GetLastError());
        registra_errore();
    }
    free(veicolo);
    return 0;
}

static DWORD WINAPI flusso_ingresso(LPVOID arg)
{
    ConfigFlusso *config;
    int i;
    int id;
    int indice;
    Veicolo *veicolo;

    config = (ConfigFlusso *)arg;
    for (i = 0; i < VEICOLI_PER_FLUSSO; i++) {
        id = config->primo_id + i;
        indice = id - 1;
        veicolo = (Veicolo *)malloc(sizeof(*veicolo));
        if (veicolo == NULL) {
            fprintf(stderr, "malloc fallita per veicolo %d\n", id);
            registra_errore();
            continue;
        }
        veicolo->id = id;
        veicolo->tipo = (TipoVeicolo)((id - 1) % 4);
        veicolo->inizio_attesa_ms = 0;
        thread_veicolo[indice] = CreateThread(
            NULL, 0, gestisci_veicolo, veicolo, 0, NULL);
        if (thread_veicolo[indice] == NULL) {
            fprintf(stderr, "CreateThread fallita per veicolo %d (errore %lu)\n",
                    id, GetLastError());
            registra_errore();
            free(veicolo);
        } else {
            thread_veicolo_creato[indice] = TRUE;
        }
        Sleep(config->ritardo_ms);
    }
    return 0;
}

int main(void)
{
    ConfigFlusso config[NUM_FLUSSI] = { { 1, 300 }, { 11, 400 } };
    HANDLE thread_flusso[NUM_FLUSSI] = { NULL, NULL };
    DWORD esito;
    DWORD fine_simulazione_ms;
    double durata;
    double attesa_media;
    double occupazione_media;
    double occupazione_picco;
    int i;
    int ammessi;
    int picco;
    int errori;
    int liberi_standard;
    int liberi_accessibili;
    int liberi_vip;

    InitializeCriticalSection(&mutex_pannello);
    sem_standard = CreateSemaphoreA(NULL, POSTI_STANDARD, POSTI_STANDARD, NULL);
    sem_accessibili = CreateSemaphoreA(NULL, POSTI_ACCESSIBILI, POSTI_ACCESSIBILI, NULL);
    sem_vip = CreateSemaphoreA(NULL, POSTI_VIP, POSTI_VIP, NULL);
    if (sem_standard == NULL || sem_accessibili == NULL || sem_vip == NULL) {
        fprintf(stderr, "CreateSemaphore fallita (errore %lu)\n", GetLastError());
        if (sem_standard != NULL) CloseHandle(sem_standard);
        if (sem_accessibili != NULL) CloseHandle(sem_accessibili);
        if (sem_vip != NULL) CloseHandle(sem_vip);
        DeleteCriticalSection(&mutex_pannello);
        return EXIT_FAILURE;
    }

    inizio_simulazione_ms = GetTickCount();
    parcheggio.ultimo_aggiornamento_ms = inizio_simulazione_ms;
    puts("Parcheggio concorrente - avvio di due flussi d'ingresso");
    for (i = 0; i < NUM_FLUSSI; i++) {
        thread_flusso[i] = CreateThread(
            NULL, 0, flusso_ingresso, &config[i], 0, NULL);
        if (thread_flusso[i] == NULL) {
            fprintf(stderr, "CreateThread fallita per il flusso %d (errore %lu)\n",
                    i + 1, GetLastError());
            registra_errore();
        }
    }

    for (i = 0; i < NUM_FLUSSI; i++) {
        if (thread_flusso[i] != NULL) {
            esito = WaitForSingleObject(thread_flusso[i], INFINITE);
            if (esito != WAIT_OBJECT_0) registra_errore();
            CloseHandle(thread_flusso[i]);
        }
    }
    for (i = 0; i < NUM_VEICOLI; i++) {
        if (thread_veicolo_creato[i]) {
            esito = WaitForSingleObject(thread_veicolo[i], INFINITE);
            if (esito != WAIT_OBJECT_0) registra_errore();
            CloseHandle(thread_veicolo[i]);
        }
    }

    EnterCriticalSection(&mutex_pannello);
    integra_occupazione();
    fine_simulazione_ms = parcheggio.ultimo_aggiornamento_ms;
    durata = (double)(DWORD)(fine_simulazione_ms - inizio_simulazione_ms) / 1000.0;
    attesa_media = parcheggio.totale_ammessi > 0
        ? parcheggio.somma_tempi_attesa / parcheggio.totale_ammessi : 0.0;
    occupazione_media = durata > 0.0
        ? parcheggio.stalli_secondi_occupati / (POSTI_TOTALI * durata) * 100.0
        : 0.0;
    occupazione_picco = (double)parcheggio.picco_occupazione / POSTI_TOTALI * 100.0;
    ammessi = parcheggio.totale_ammessi;
    picco = parcheggio.picco_occupazione;
    errori = parcheggio.errori_esecuzione;
    liberi_standard = parcheggio.liberi_standard;
    liberi_accessibili = parcheggio.liberi_accessibili;
    liberi_vip = parcheggio.liberi_vip;
    LeaveCriticalSection(&mutex_pannello);

    puts("\n--- MODULO STATISTICHE ---");
    printf("Veicoli ammessi: %d\n", ammessi);
    printf("Attesa media in coda: %.3f s\n", attesa_media);
    printf("Tasso medio di occupazione: %.1f%%\n", occupazione_media);
    printf("Picco di occupazione: %d/%d (%.1f%%)\n",
           picco, POSTI_TOTALI, occupazione_picco);
    printf("Stato finale: standard=%d, accessibili=%d, VIP=%d posti liberi\n",
           liberi_standard, liberi_accessibili, liberi_vip);
    printf("Errori di esecuzione: %d\n", errori);

    CloseHandle(sem_standard);
    CloseHandle(sem_accessibili);
    CloseHandle(sem_vip);
    DeleteCriticalSection(&mutex_pannello);
    return errori == 0 ? EXIT_SUCCESS : EXIT_FAILURE;
}
