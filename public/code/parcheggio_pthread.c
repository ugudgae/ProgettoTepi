/*
 * PARCHEGGIO CONCORRENTE — versione POSIX (Linux/macOS)
 * Compilazione: gcc -std=c11 -Wall -Wextra -O2 -pthread parcheggio_pthread.c -o parcheggio
 * Avvio:        ./parcheggio
 *
 * I thread dei veicoli sono reali. Semafori nominati (sem_open) evitano il
 * limite di sem_init su macOS; il mutex protegge contatori e statistiche.
 */
#define _POSIX_C_SOURCE 200809L

#include <errno.h>
#include <fcntl.h>
#include <pthread.h>
#include <semaphore.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#include <unistd.h>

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
    time_t tempo_arrivo; /* Orario civile per il log; le durate usano clock monotono. */
    struct timespec inizio_attesa;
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
    struct timespec ultimo_aggiornamento;
} Parcheggio;

typedef struct { int primo_id; int ritardo_ms; } ConfigFlusso;

static Parcheggio park = {
    .disponibili_standard = POSTI_STANDARD,
    .disponibili_disabili = POSTI_DISABILI,
    .disponibili_vip = POSTI_VIP
};
static sem_t *sem_standard;
static sem_t *sem_disabili;
static sem_t *sem_vip;
static char nome_sem_standard[64];
static char nome_sem_disabili[64];
static char nome_sem_vip[64];
static pthread_mutex_t mutex_pannello;
static pthread_t thread_auto[TOT_VEICOLI];
static bool auto_creata[TOT_VEICOLI];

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

/* Le moto sono distinte nel log, ma condividono il semaforo standard. */
static sem_t *semaforo_per(TipoVeicolo tipo)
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

/* Integra l'occupazione prima di ogni variazione: l'unità è stalli × secondi. */
static void integra_occupazione(void)
{
    struct timespec adesso;
    clock_gettime(CLOCK_MONOTONIC, &adesso);
    double trascorso = (double)(adesso.tv_sec - park.ultimo_aggiornamento.tv_sec)
        + (double)(adesso.tv_nsec - park.ultimo_aggiornamento.tv_nsec) / 1000000000.0;
    park.stalli_secondi_occupati += occupati_totali() * trascorso;
    park.ultimo_aggiornamento = adesso;
}

static void dormi_ms(long millisecondi)
{
    struct timespec attesa = {
        .tv_sec = millisecondi / 1000,
        .tv_nsec = (millisecondi % 1000) * 1000000L
    };
    while (nanosleep(&attesa, &attesa) == -1 && errno == EINTR) {
        /* Completa il tempo residuo se arriva un segnale. */
    }
}

static int attendi_semaforo(sem_t *semaforo)
{
    while (sem_wait(semaforo) == -1) {
        if (errno != EINTR) return -1;
    }
    return 0;
}

static double secondi_tra(struct timespec inizio, struct timespec fine)
{
    return (double)(fine.tv_sec - inizio.tv_sec)
         + (double)(fine.tv_nsec - inizio.tv_nsec) / 1000000000.0;
}

/* sem_open è disponibile su macOS e Linux; ogni processo usa nomi univoci. */
static int crea_semafori(void)
{
    long pid = (long)getpid();
    (void)snprintf(nome_sem_standard, sizeof(nome_sem_standard), "/park_std_%ld", pid);
    (void)snprintf(nome_sem_disabili, sizeof(nome_sem_disabili), "/park_dis_%ld", pid);
    (void)snprintf(nome_sem_vip, sizeof(nome_sem_vip), "/park_vip_%ld", pid);
    (void)sem_unlink(nome_sem_standard);
    (void)sem_unlink(nome_sem_disabili);
    (void)sem_unlink(nome_sem_vip);

    sem_standard = sem_open(nome_sem_standard, O_CREAT | O_EXCL, 0600, POSTI_STANDARD);
    if (sem_standard == SEM_FAILED) return -1;
    sem_disabili = sem_open(nome_sem_disabili, O_CREAT | O_EXCL, 0600, POSTI_DISABILI);
    if (sem_disabili == SEM_FAILED) return -1;
    sem_vip = sem_open(nome_sem_vip, O_CREAT | O_EXCL, 0600, POSTI_VIP);
    return sem_vip == SEM_FAILED ? -1 : 0;
}

static void chiudi_semafori(void)
{
    if (sem_standard != NULL && sem_standard != SEM_FAILED) (void)sem_close(sem_standard);
    if (sem_disabili != NULL && sem_disabili != SEM_FAILED) (void)sem_close(sem_disabili);
    if (sem_vip != NULL && sem_vip != SEM_FAILED) (void)sem_close(sem_vip);
    if (nome_sem_standard[0] != '\0') (void)sem_unlink(nome_sem_standard);
    if (nome_sem_disabili[0] != '\0') (void)sem_unlink(nome_sem_disabili);
    if (nome_sem_vip[0] != '\0') (void)sem_unlink(nome_sem_vip);
}

static void registra_errore(void)
{
    pthread_mutex_lock(&mutex_pannello);
    park.errori_esecuzione++;
    pthread_mutex_unlock(&mutex_pannello);
}

static void *gestisci_veicolo(void *arg)
{
    Veicolo *v = arg; /* pthread consegna il puntatore Veicolo* passato dal flusso. */
    sem_t *semaforo = semaforo_per(v->tipo);
    struct timespec fine_attesa;
    int liberi_standard, liberi_vip, liberi_disabili;

    clock_gettime(CLOCK_MONOTONIC, &v->inizio_attesa);
    pthread_mutex_lock(&mutex_pannello);
    park.in_attesa++;
    int in_coda = park.in_attesa;
    pthread_mutex_unlock(&mutex_pannello);
    printf("[Ingresso] Veicolo %02d (%s) in coda; in attesa: %d\n",
           v->id, nome_tipo(v->tipo), in_coda);

    /* Se la categoria è piena, il thread dorme qui senza fare busy-waiting. */
    if (attendi_semaforo(semaforo) == -1) {
        pthread_mutex_lock(&mutex_pannello);
        park.in_attesa--;
        park.errori_esecuzione++;
        pthread_mutex_unlock(&mutex_pannello);
        perror("sem_wait");
        free(v);
        return NULL;
    }
    clock_gettime(CLOCK_MONOTONIC, &fine_attesa);

    pthread_mutex_lock(&mutex_pannello);
    integra_occupazione();
    park.in_attesa--;
    (*posti_per(v->tipo))--;
    park.totale_ammessi++;
    park.somma_tempi_attesa += secondi_tra(v->inizio_attesa, fine_attesa);
    int occupati = occupati_totali();
    if (occupati > park.picco_occupazione) park.picco_occupazione = occupati;
    liberi_standard = park.disponibili_standard;
    liberi_vip = park.disponibili_vip;
    liberi_disabili = park.disponibili_disabili;
    pthread_mutex_unlock(&mutex_pannello);

    /* La stampa è fuori dal mutex: stdout può bloccare, lo stato no. */
    printf("[PARCHEGGIO] Veicolo %02d entrato (%s). Liberi: standard=%d, VIP=%d, disabili=%d\n",
           v->id, nome_tipo(v->tipo), liberi_standard, liberi_vip, liberi_disabili);

    /* La permanenza non trattiene il mutex: gli altri veicoli avanzano in parallelo. */
    dormi_ms(2000L + (v->id % 4) * 1000L);

    pthread_mutex_lock(&mutex_pannello);
    integra_occupazione();
    (*posti_per(v->tipo))++;
    liberi_standard = park.disponibili_standard;
    liberi_vip = park.disponibili_vip;
    liberi_disabili = park.disponibili_disabili;
    pthread_mutex_unlock(&mutex_pannello);
    printf("[Uscita] Veicolo %02d uscito. Liberi: standard=%d, VIP=%d, disabili=%d\n",
           v->id, liberi_standard, liberi_vip, liberi_disabili);

    /* Un permesso acquisito viene restituito esattamente una volta. */
    if (sem_post(semaforo) == -1) {
        perror("sem_post");
        registra_errore();
    }
    free(v);
    return NULL;
}

static void *flusso_ingresso(void *arg)
{
    ConfigFlusso *config = arg;
    for (int i = 0; i < VEICOLI_PER_FLUSSO; i++) {
        int id = config->primo_id + i;
        int indice = id - 1;
        Veicolo *v = malloc(sizeof(*v));
        if (v == NULL) {
            perror("malloc");
            registra_errore();
            continue;
        }
        v->id = id;
        v->tipo = (TipoVeicolo)((id - 1) % 4); /* Sequenza riproducibile; MOTO usa posti standard. */
        v->tempo_arrivo = time(NULL);

        int esito = pthread_create(&thread_auto[indice], NULL, gestisci_veicolo, v);
        if (esito == 0) {
            auto_creata[indice] = true; /* Gli intervalli d'indici dei due flussi non si sovrappongono. */
        } else {
            fprintf(stderr, "Impossibile creare il thread del veicolo %d (errore %d)\n", id, esito);
            registra_errore();
            free(v);
        }
        dormi_ms(config->ritardo_ms);
    }
    return NULL;
}

int main(void)
{
    pthread_t flussi[2];
    bool flusso_creato[2] = { false, false };
    ConfigFlusso config[2] = { { 1, 300 }, { 11, 400 } };
    struct timespec inizio_simulazione;

    if (pthread_mutex_init(&mutex_pannello, NULL) != 0) {
        fprintf(stderr, "Errore inizializzazione mutex\n");
        return EXIT_FAILURE;
    }
    if (crea_semafori() == -1) {
        perror("sem_open");
        chiudi_semafori();
        pthread_mutex_destroy(&mutex_pannello);
        return EXIT_FAILURE;
    }
    clock_gettime(CLOCK_MONOTONIC, &inizio_simulazione);
    park.ultimo_aggiornamento = inizio_simulazione;

    puts("Parcheggio concorrente — avvio di due flussi d'ingresso");
    for (int i = 0; i < 2; i++) {
        int esito = pthread_create(&flussi[i], NULL, flusso_ingresso, &config[i]);
        if (esito == 0) {
            flusso_creato[i] = true;
        } else {
            fprintf(stderr, "Impossibile creare il flusso %d (errore %d)\n", i + 1, esito);
            registra_errore();
        }
    }

    /* Prima si uniscono i produttori, poi tutti i thread-veicolo creati. */
    for (int i = 0; i < 2; i++)
        if (flusso_creato[i]) (void)pthread_join(flussi[i], NULL);
    for (int i = 0; i < TOT_VEICOLI; i++)
        if (auto_creata[i]) (void)pthread_join(thread_auto[i], NULL);

    pthread_mutex_lock(&mutex_pannello);
    integra_occupazione();
    struct timespec fine_simulazione = park.ultimo_aggiornamento;
    double durata = secondi_tra(inizio_simulazione, fine_simulazione);
    double attesa_media = park.totale_ammessi > 0
        ? park.somma_tempi_attesa / park.totale_ammessi : 0.0;
    double occupazione_media = durata > 0.0
        ? park.stalli_secondi_occupati / (TOT_POSTI * durata) * 100.0 : 0.0;
    double occupazione_picco = (double)park.picco_occupazione / TOT_POSTI * 100.0;
    int ammessi = park.totale_ammessi;
    int errori = park.errori_esecuzione;
    int liberi_standard = park.disponibili_standard;
    int liberi_vip = park.disponibili_vip;
    int liberi_disabili = park.disponibili_disabili;
    int picco = park.picco_occupazione;
    pthread_mutex_unlock(&mutex_pannello);

    puts("\n--- MODULO STATISTICHE ---");
    printf("Veicoli ammessi: %d\n", ammessi);
    printf("Attesa media in coda: %.3f s\n", attesa_media);
    printf("Tasso medio di occupazione: %.1f%%\n", occupazione_media);
    printf("Picco di occupazione: %d/%d (%.1f%%)\n", picco, TOT_POSTI, occupazione_picco);
    printf("Stato finale: standard=%d, VIP=%d, disabili=%d posti liberi\n",
           liberi_standard, liberi_vip, liberi_disabili);
    printf("Errori di esecuzione: %d\n", errori);

    chiudi_semafori();
    pthread_mutex_destroy(&mutex_pannello);
    return errori == 0 ? EXIT_SUCCESS : EXIT_FAILURE;
}
