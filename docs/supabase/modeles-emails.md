# Modèles d'e-mails de Supabase Auth, en français

À coller dans Supabase (projet test, puis prod) > **Authentication > Emails > Templates**.
Chaque modèle a un **sujet** et un **corps** (onglet « Source »). Les e-mails partent par le SMTP de Brevo.

Ne change pas les variables entre doubles accolades (`{{ .ConfirmationURL }}`…) : Supabase les remplace.

---

## 1. Confirm signup (confirmation d'inscription)

**Sujet**

```
Confirme ton adresse pour Konfirm
```

**Corps**

```html
<p>Bonjour,</p>
<p>Bienvenue sur Konfirm ! Il reste une étape : confirme ton adresse e-mail.</p>
<p><a href="{{ .ConfirmationURL }}">Confirmer mon adresse</a></p>
<p>Si tu n'as pas créé de compte sur Konfirm, ignore cet e-mail.</p>
```

---

## 2. Reset password (mot de passe oublié)

**Sujet**

```
Choisis un nouveau mot de passe Konfirm
```

**Corps**

```html
<p>Bonjour,</p>
<p>Tu as demandé à changer ton mot de passe Konfirm. Clique sur le lien pour en choisir un nouveau.</p>
<p><a href="{{ .ConfirmationURL }}">Choisir un nouveau mot de passe</a></p>
<p>Le lien est valable une heure. Si tu n'as rien demandé, ignore cet e-mail : ton mot de passe ne change pas.</p>
```

---

## 3. Change email address (changement d'adresse e-mail)

**Sujet**

```
Confirme ta nouvelle adresse pour Konfirm
```

**Corps**

```html
<p>Bonjour,</p>
<p>Tu as demandé à remplacer {{ .Email }} par {{ .NewEmail }} sur Konfirm.</p>
<p><a href="{{ .ConfirmationURL }}">Confirmer le changement</a></p>
<p>Si tu n'as rien demandé, ignore cet e-mail et préviens le propriétaire de ton organisation.</p>
```

---

## Adresses à déclarer dans Supabase (Authentication > URL Configuration)

Sur ce PC, l'interface tourne sur le port **8081** (8080 est pris par un autre programme).

- **Site URL** : `http://localhost:8081`
- **Redirect URLs** :
  - `http://localhost:8081/auth/retour` (Google et confirmation d'inscription)
  - `http://localhost:8081/nouveau-mot-de-passe` (mot de passe oublié)

Dans Google Cloud, l'origine JavaScript autorisée devient `http://localhost:8081`.
