/* Capteurs (Kiwi écoute) : rtl_433 dans le navigateur. Aucune modification de rtl_433 : ce fichier l'inclut, remplace l'entrée par des blocs venus de la page,
   et sort une ligne JSON par appareil reçu. GPL-2.0-or-later, comme rtl_433 : https://github.com/merbanan/rtl_433 (version 25.12). */
#define main main_rtl_433
#include "rtl_433.c"
#undef main
#include <emscripten.h>

EMSCRIPTEN_KEEPALIVE int ec_debut(unsigned frequence, unsigned debit)
{
    r_cfg_t *cfg = &g_cfg;
    struct dm_state *demod;
    r_init_cfg(cfg);
    demod = cfg->demod;
    setbuf(stdout, NULL);
    cfg->frequency[0]     = frequence;
    cfg->frequencies      = 1;
    cfg->center_frequency = frequence;
    cfg->samp_rate        = debit;
    cfg->report_meta      = 1; // -M level
    cfg->report_time      = REPORT_TIME_OFF;
    demod->sample_size    = sizeof(uint8_t) * 2; // CU8
    pulse_detect_set_levels(demod->pulse_detect, demod->use_mag_est, demod->level_limit, demod->min_level, demod->min_snr, demod->detect_verbosity);
    add_json_output(cfg, NULL);
    register_all_protocols(cfg, 0);
    demod->enable_FM_demod = 1;
    char const **champs = well_known_output_fields(cfg);
    start_outputs(cfg, champs);
    free((void *)champs);
    return (int)demod->r_devs.len;
}

EMSCRIPTEN_KEEPALIVE void ec_bloc(unsigned char *iq, unsigned n)
{
    sdr_callback(iq, n, &g_cfg);
}
