DEPLOY (PC par kuch install nahi karna):
1. github.com par new repository banayein, ye saari files upload karein (Add file > Upload files).
2. vercel.com > Add New > Project > us repo ko Import karein.
3. Vercel > Storage > Neon (Postgres) create karein aur project se connect karein.
   Isse DATABASE_URL khud set ho jata hai.
4. Project Settings > Environment Variables: ADMIN_PASSWORD = apna password. Phir Redeploy.
5. Customers: your-app.vercel.app   Admin: your-app.vercel.app/admin.html
