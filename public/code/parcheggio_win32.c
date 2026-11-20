/*
 * PARCHEGGIO CONCORRENTE — versione Windows (Win32)
 * Developer Command Prompt (Visual Studio recente):
 *   cl /std:c11 /W4 /O2 parcheggio_win32.c
 * Oppure con MinGW:
 *   gcc -std=c11 -Wall -Wextra -O2 parcheggio_win32.c -o parcheggio.exe
 *
 * Il codice conserva le tre categorie e i due ingressi dell'esercizio; corregge
 * cast, stringhe, handle, MOTO, gestione dei thread e statistica d'occupazione.
 */
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>

#define TOT_POSTI 50
#define POSTI_DISABILI 5
#define POSTI_VIP 10
#define POSTI_STANDARD 35
#define VEICOLI_PER_FLUSSO 10
#define TOT_VEICOLI (VEICOLI_PER_FLUSSO * 2)

typedef enum { AUTO_STANDARD, MOTO, AUTO_DISABILI, AUTO_VIP } TipoVeicolo;

typedef struct {
    int id;
    TipoVeicolo tipo;
    time_t tempo_arrivo;
    ULONGLONG inizio_attesa_ms;
} Veicolo;

typedef struct {
    int disponibili_standard;
    int disponibili_disabili;
    int disponibili_vip;
    int in_attesa;
    int totale_ammessi;
    int picco_occupazione;
    int errori_esecuzione;
    double somma_tempi_attesa;
    double stalli_secondi_occupati;
    ULONGLONG ultimo_aggiornamento_ms;
} Parcheggio;

typedef struct { int primo_id; int ritardo_ms; } ConfigFlusso;

static Parcheggio park = { POSTI_STANDARD, POSTI_DISABILI, POSTI_VIP, 0, 0, 0, 0, 0.0, 0.0, 0 };
static CRITICAL_SECTION mutex_pannello;
static HANDLE sem_standard, sem_disabili, sem_vip;
static HANDLE thread_auto[TOT_VEICOLI];
static BOOL auto_creata[TOT_VEICOLI];
static ULONGLONG inizio_simulazione_ms;

static const char *nome_tipo(TipoVeicolo tipo)
{
    switch (tipo) {
    case AUTO_STANDARD: return "standard";
    case MOTO: return "moto (categoria standard)";
    case AUTO_DISABILI: return "disabili";
    case AUTO_VIP: return "VIP";
    }
    return "sconosciuto";
}

/* HANDLE è già il valore da passare alle API Win32, non un HANDLE*. */
static HANDLE semaforo_per(TipoVeicolo tipo)
{
    if (tipo == AUTO_DISABILI) return sem_disabili;
    if (tipo == AUTO_VIP) return sem_vip;
    return sem_standard;
}

static int *posti_per(TipoVeicolo tipo)
{
    if (tipo == AUTO_DISABILI) return &park.disponibili_disabili;
    if (tipo == AUTO_VIP) return &park.disponibili_vip;
    return &park.disponibili_standard;
}

static int occupati_totali(void)
{
    return TOT_POSTI - park.disponibili_standard
                     - park.disponibili_disabili
                     - park.disponibili_vip;
}

/* Integra stalli × secondi prima di ogni cambiamento di capienza. */
static void integra_occupazione(void)
{
    ULONGLONG adesso = GetTickCount64();
    double trascorso = (double)(adesso - park.ultimo_aggiornamento_ms) / 1000.0;
    park.stalli_secondi_occupati += occupati_totali() * trascorso;
    park.ultimo_aggiornamento_ms = adesso;
}

static void registra_errore(void)
{
    EnterCriticalSection(&mutex_pannello);
    park.errori_esecuzione++;
    LeaveCriticalSection(&mutex_pannello);
}

static DWORD WINAPI gestisci_veicolo(LPVOID arg)
{
    Veicolo *v = (Veicolo *)arg; /* Cast corretto del puntatore passato a CreateThread. */
    HANDLE semaforo = semaforo_per(v->tipo);
    int liberi_standard, liberi_vip, liberi_disabili;

    v->inizio_attesa_ms = GetTickCount64();
    EnterCriticalSection(&mutex_pannello);
    park.in_attesa++;
    int in_coda = park.in_attesa;
    LeaveCriticalSection(&mutex_pannello);
    printf("[Ingresso] Veicolo %02d (%s) in coda; in attesa: %d\n",
           v->id, nome_tipo(v->tipo), in_coda);

    /* INFINITE sospende il thread finché non viene rilasciato un permesso. */
    DWORD esito = WaitForSingleObject(semaforo, INFINITE);
    if (esito != WAIT_OBJECT_0) {
        EnterCriticalSection(&mutex_pannello);
        park.in_attesa--;
        park.errori_esecuzione++;
        LeaveCriticalSection(&mutex_pannello);
        fprintf(stderr, "Attesa semaforo fallita per veicolo %d\n", v->id);
        free(v);
        return 1;
    }
    ULONGLONG fine_attesa_ms = GetTickCount64();
    double tempo_attesa = (double)(fine_attesa_ms - v->inizio_attesa_ms) / 1000.0;

    EnterCriticalSection(&mutex_pannello);
    integra_occupazione();
    park.in_attesa--;
    (*posti_per(v->tipo))--;
    park.totale_ammessi++;
    park.somma_tempi_attesa += tempo_attesa;
    int occupati = occupati_totali();
    if (occupati > park.picco_occupazione) park.picco_occupazione = occupati;
    liberi_standard = park.disponibili_standard;
    liberi_vip = park.disponibili_vip;
    liberi_disabili = park.disponibili_disabili;
    LeaveCriticalSection(&mutex_pannello);
    /* I/O fuori dalla sezione critica: una console lenta non blocca le auto. */
    printf("[PARCHEGGIO] Veicolo %02d entrato (%s). Liberi: standard=%d, VIP=%d, disabili=%d\n",
           v->id, nome_tipo(v->tipo), liberi_standard, liberi_vip, liberi_disabili);

    Sleep((DWORD)(2000 + (v->id % 4) * 1000)); /* Sosta di 2–5 s senza tenere il lock. */

    EnterCriticalSection(&mutex_pannello);
    integra_occupazione();
    (*posti_per(v->tipo))++;
    liberi_standard = park.disponibili_standard;
    liberi_vip = park.disponibili_vip;
    liberi_disabili = park.disponibili_disabili;
    LeaveCriticalSection(&mutex_pannello);
    printf("[Uscita] Veicolo %02d uscito. Liberi: standard=%d, VIP=%d, disabili=%d\n",
           v->id, liberi_standard, liberi_vip, liberi_disabili);

    if (!ReleaseSemaphore(semaforo, 1, NULL)) {
        fprintf(stderr, "ReleaseSemaphore fallita per veicolo %d\n", v->id);
        registra_errore();
    }
    free(v);
    return 0;
}

static DWORD WINAPI flusso_ingresso(LPVOID arg)
{
    ConfigFlusso *config = (ConfigFlusso *)arg;
    for (int i = 0; i < VEICOLI_PER_FLUSSO; i++) {
        int id = config->primo_id + i;
        int indice = id - 1;
        Veicolo *v = malloc(sizeof(*v));
        if (v == NULL) {
            fprintf(stderr, "malloc fallita per veicolo %d\n", id);
            registra_errore();
            continue;
        }
        v->id = id;
        v->tipo = (TipoVeicolo)((id - 1) % 4); /* Sequenza riproducibile; MOTO usa posti standard. */
        v->tempo_arrivo = time(NULL);
        thread_auto[indice] = CreateThread(NULL, 0, gestisci_veicolo, v, 0, NULL);
        if (thread_auto[indice] == NULL) {
            fprintf(stderr, "CreateThread fallita per veicolo %d (errore %lu)\n", id, GetLastError());
            registra_errore();
            free(v);
        } else {
            auto_creata[indice] = TRUE; /* I due flussi scrivono intervalli d'indici distinti. */
        }
        Sleep((DWORD)config->ritardo_ms);
    }
    return 0;
}

int main(void)
{
    ConfigFlusso config[2] = { { 1, 300 }, { 11, 400 } };
    HANDLE flussi[2] = { NULL, NULL };

    InitializeCriticalSection(&mutex_pannello);
    sem_standard = CreateSemaphoreA(NULL, POSTI_STANDARD, POSTI_STANDARD, NULL);
    sem_disabili = CreateSemaphoreA(NULL, POSTI_DISABILI, POSTI_DISABILI, NULL);
    sem_vip = CreateSemaphoreA(NULL, POSTI_VIP, POSTI_VIP, NULL);
    if (sem_standard == NULL || sem_disabili == NULL || sem_vip == NULL) {
        fprintf(stderr, "CreateSemaphore fallita (errore %lu)\n", GetLastError());
        if (sem_standard != NULL) CloseHandle(sem_standard);
        if (sem_disabili != NULL) CloseHandle(sem_disabili);
        if (sem_vip != NULL) CloseHandle(sem_vip);
        DeleteCriticalSection(&mutex_pannello);
        return EXIT_FAILURE;
    }

    inizio_simulazione_ms = GetTickCount64();
    park.ultimo_aggiornamento_ms = inizio_simulazione_ms;
    puts("Parcheggio concorrente — avvio di due flussi d'ingresso");
    for (int i = 0; i < 2; i++) {
        flussi[i] = CreateThread(NULL, 0, flusso_ingresso, &config[i], 0, NULL);
        if (flussi[i] == NULL) {
            fprintf(stderr, "CreateThread fallita per il flusso %d (errore %lu)\n", i + 1, GetLastError());
            registra_errore();
        }
    }

    /* Prima si attendono i produttori, poi ogni thread veicolo effettivamente creato. */
    for (int i = 0; i < 2; i++)
        if (flussi[i] != NULL) WaitForSingleObject(flussi[i], INFINITE);
    for (int i = 0; i < 2; i++)
        if (flussi[i] != NULL) CloseHandle(flussi[i]);
    for (int i = 0; i < TOT_VEICOLI; i++) {
        if (auto_creata[i]) {
            WaitForSingleObject(thread_auto[i], INFINITE);
            CloseHandle(thread_auto[i]);
        }
    }

    EnterCriticalSection(&mutex_pannello);
    integra_occupazione();
    double durata = (double)(park.ultimo_aggiornamento_ms - inizio_simulazione_ms) / 1000.0;
    double attesa_media = park.totale_ammessi > 0
        ? park.somma_tempi_attesa / park.totale_ammessi : 0.0;
    double occupazione_media = durata > 0.0
        ? park.stalli_secondi_occupati / (TOT_POSTI * durata) * 100.0 : 0.0;
    double occupazione_picco = (double)park.picco_occupazione / TOT_POSTI * 100.0;
    int ammessi = park.totale_ammessi;
    int picco = park.picco_occupazione;
    int errori = park.errori_esecuzione;
    int liberi_standard = park.disponibili_standard;
    int liberi_vip = park.disponibili_vip;
    int liberi_disabili = park.disponibili_disabili;
    LeaveCriticalSection(&mutex_pannello);

    puts("\n--- MODULO STATISTICHE ---");
    printf("Veicoli ammessi: %d\n", ammessi);
    printf("Attesa media in coda: %.3f s\n", attesa_media);
    printf("Tasso medio di occupazione: %.1f%%\n", occupazione_media);
    printf("Picco di occupazione: %d/%d (%.1f%%)\n", picco, TOT_POSTI, occupazione_picco);
    printf("Stato finale: standard=%d, VIP=%d, disabili=%d posti liberi\n",
           liberi_standard, liberi_vip, liberi_disabili);
    printf("Errori di esecuzione: %d\n", errori);

    CloseHandle(sem_standard);
    CloseHandle(sem_disabili);
    CloseHandle(sem_vip);
    DeleteCriticalSection(&mutex_pannello);
    return errori == 0 ? EXIT_SUCCESS : EXIT_FAILURE;
}
