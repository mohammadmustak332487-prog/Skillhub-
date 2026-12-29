SKILLHUB V5 — SETUP GUIDE (Hindi)

Is version mein Render ke local JSON/file storage ka istemal nahi hota. Courses, students aur registrations Supabase PostgreSQL database mein save honge. Isliye Render par redeploy/restart karne se records delete nahi honge.

1) Supabase database banayein
- https://supabase.com par project banayein.
- Project ke SQL Editor mein `supabase-schema.sql` ka poora code paste karke RUN karein. Is updated version mein course_resources table aur private `course-resources` Storage bucket bhi isi SQL se banenge.
- Project Settings > API mein Project URL aur service_role key copy karein.
- service_role key ko kisi ko share na karein aur frontend files mein kabhi na daalein.

2) Render environment variables
Render > SkillHub service > Environment mein ye variables add karein:
SUPABASE_URL = aapka Supabase Project URL
SUPABASE_SERVICE_ROLE_KEY = Supabase service_role key
APP_SECRET = ek lamba random secret (kam se kam 32 characters)
ADMIN_EMAIL = admin ka email
ADMIN_PASSWORD = admin ka strong password

ADMIN_EMAIL aur ADMIN_PASSWORD ko chat mein mat bhejein. Inhe sirf Render Environment mein rakhein.

3) Render deployment
- ZIP extract karke GitHub repository mein saari files replace/upload karein.
- `package.json`, `server.js`, `supabase-schema.sql`, `public/` root folder mein hone chahiye.
- Render Build Command: npm install
- Render Start Command: npm start
- Deploy karein.
- Health check: https://YOUR-APP.onrender.com/api/health
  Response mein ok:true, database:true, configured:true aana chahiye.

4) Pehla course add karein
- Homepage par Admin Login kholein.
- Render ke ADMIN_EMAIL aur ADMIN_PASSWORD se login karein.
- Admin dashboard mein Add new course se course add karein.
- Student homepage se course select karke registration kar sakta hai.
- Baad mein Student Dashboard > Explore more courses se additional courses register kar sakta hai.

IMPORTANT
- Existing purane JSON data is naye Supabase database mein automatic transfer nahi hoga. Purane data ko delete na karein; purani files/backup sambhal kar rakhein. Existing student/course records ko migrate karna ho to pehle unka backup export karke alag migration karein.
- Student accounts mein sirf zaroori details (naam, email) rakhein. Students ko clear privacy notice dein.
- Admin suspend karne par student ka naya login aur protected dashboard access block ho jata hai.
- Course delete karne ke bajay Deactivate karna behtar hai; isse purane registrations ka record bana rehta hai.


5) Video aur notes upload
- Admin Dashboard > Course Management mein har course ke andar Upload video / notes section milega.
- Material title (optional) dein, type choose karein aur file select karke Upload material dabayein.
- Video file video/* honi chahiye. Notes ke liye PDF, DOC, DOCX ya TXT supported hain.
- Maximum upload size 250 MB per file hai. Badi videos ko compress karein ya external video hosting/CDN use karein.
- Student apne registered course card mein material links dekhega. Signed links 1 ghante ke liye valid hote hain; page refresh karke naya link mil jayega.
- Course ke resources delete karne ka option admin ko milega.
- SQL Editor mein updated SQL poora dobara run karna safe hai; CREATE IF NOT EXISTS aur bucket upsert use hua hai.


5) Admin-Student Messaging (V7 update)
- Supabase SQL Editor mein updated `supabase-schema.sql` ka poora SQL dobara RUN karein. Ismein messages table create hoti hai. `if not exists` use hua hai, isliye existing courses/students/resources delete nahi honge.
- Student Dashboard mein Message Admin box se message bhej sakta hai.
- Admin Dashboard ke Student Messages / Inbox mein conversation select karke reply kar sakta hai.
- Har conversation student_id se linked hai; student API sirf logged-in student ke messages return karti hai.
