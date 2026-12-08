# Sync Catalogue Awin — Déploiement VPS Hostinger

Script Node.js ESM en streaming à très faible empreinte mémoire pour synchroniser chaque nuit les flux produits Awin (`.csv` ou `.csv.gz`) dans `public.merchant_offers` sur Supabase.

---

## 1. Installation sur le VPS

```bash
mkdir -p /opt/jolylist-awin-sync
# Copier package.json, sync-awin.mjs et sample-awin.csv dans /opt/jolylist-awin-sync/
cd /opt/jolylist-awin-sync
npm install --omit=dev
```

Créer le fichier d'environnement `/opt/jolylist-awin-sync/.env` (droits stricts `chmod 600`) :

```env
SUPABASE_URL=https://zfeejyzdwfvrhpkblpza.supabase.co
SUPABASE_SERVICE_ROLE_KEY=votre_cle_service_role_supabase
AWIN_FEED_URL=https://productdata.awin.com/datafeed/download/apikey/VOTRE_CLE/language/fr/fid/VOS_FEED_IDS/columns/.../format/csv/delimiter/%2C/compression/gzip/
```

---

## 2. Tests manuels

### Test à sec (`--dry-run`, sans appel Supabase)

```bash
cd /opt/jolylist-awin-sync
node sync-awin.mjs --file=./sample-awin.csv --dry-run
```

### Exécution réelle (avec `.env`)

```bash
cd /opt/jolylist-awin-sync
set -a && . ./.env && set +a && node sync-awin.mjs >> /var/log/jolylist-awin-sync.log 2>&1
```

---

## 3. Planification Cron à 04h00 chaque nuit

Ouvrir `crontab -e` et ajouter :

```cron
0 4 * * * cd /opt/jolylist-awin-sync && /bin/bash -c 'set -a && source .env && set +a && /usr/bin/node sync-awin.mjs' >> /var/log/jolylist-awin-sync.log 2>&1
```

> **Sécurité anti-panne :** si Awin ne renvoie aucune ligne valide (`validRowsAccepted === 0`), `mark_stale_merchant_offers(48)` n'est pas exécutée afin de ne jamais vider le catalogue en cas de coupure réseau.
