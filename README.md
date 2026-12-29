# Leave Request Portal

HTML + CSS + JavaScript front end, Netlify Function (Node) back end, MySQL database.

## 1. Create a MySQL database
Netlify does not host MySQL. Create one on a hosted service with a free tier
(for example TiDB Cloud or Aiven). Note the host, port, user, password and
database name. Run `schema.sql` in its SQL editor or MySQL Workbench.

## 2. Push to GitHub
    git init
    git add .
    git commit -m "Leave request portal"
    git branch -M main
    git remote add origin https://github.com/<you>/leave-portal.git
    git push -u origin main

## 3. Deploy on Netlify
Add a new project -> Import from GitHub -> pick the repo. Settings come from netlify.toml.
Drag-and-drop upload will not work, because the function needs a build.

Add these environment variables, then redeploy:

| Name        | Value |
|-------------|-------|
| DB_HOST     | database host |
| DB_PORT     | database port (TiDB uses 4000) |
| DB_USER     | database user |
| DB_PASSWORD | database password |
| DB_NAME     | database name |
| JWT_SECRET  | a long random string (32+ characters) |
| DB_CA       | only if your provider gives a CA certificate (Aiven does) |

## 4. Make an admin
Register on the site, then run:

    UPDATE users SET role = 'admin' WHERE email = 'you@example.com';

Log out and log in again.

## Run locally
    npm install
    npx netlify-cli dev

Put the same variables in a `.env` file. For a local MySQL without SSL add `DB_SSL=false`.
