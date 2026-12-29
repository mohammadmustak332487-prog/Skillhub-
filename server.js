import express from "express";
import cors from "cors";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import multer from "multer";
import { createClient } from "@supabase/supabase-js";

const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 250 * 1024 * 1024 } });
app.set("trust proxy", 1);
app.use(cors());
app.use(express.json({ limit: "30kb" }));
app.use(express.static("public"));

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, APP_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
const missing = ["SUPABASE_URL","SUPABASE_SERVICE_ROLE_KEY","APP_SECRET","ADMIN_EMAIL","ADMIN_PASSWORD"].filter(k=>!process.env[k]);
const db = SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY
  ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession:false } }) : null;

const fail = (res, status, message) => res.status(status).json({ ok:false, message });
const sign = (payload) => jwt.sign(payload, APP_SECRET, { expiresIn:"7d" });
function auth(req,res,next) {
  const token=(req.headers.authorization||"").replace(/^Bearer\s+/i,"");
  try { req.user=jwt.verify(token, APP_SECRET); next(); }
  catch { return fail(res,401,"Please log in again."); }
}
const adminOnly=(req,res,next)=>req.user?.role==="admin"?next():fail(res,403,"Admin access required.");
const studentOnly=(req,res,next)=>req.user?.role==="student"?next():fail(res,403,"Student access required.");
async function activeStudent(req,res,next) {
  if(req.user?.role!=="student") return fail(res,403,"Student access required.");
  const {data,error}=await db.from("students").select("id,status").eq("id",req.user.id).maybeSingle();
  if(error) return fail(res,500,"Could not verify student account.");
  if(!data || data.status!=="active") return fail(res,403,"Your account is suspended. Contact the administrator.");
  next();
}
app.get("/api/health",(req,res)=>res.json({ok:true,app:"SkillHub",database:!!db,configured:!missing.length}));
app.use("/api",(req,res,next)=>{
  if(missing.length) return fail(res,503,"Server setup incomplete. Configure the required Render environment variables.");
  if(!db) return fail(res,503,"Database is not configured.");
  next();
});

app.post("/api/admin/login", (req,res)=>{
  const email=String(req.body.email||"").trim().toLowerCase();
  const password=String(req.body.password||"");
  if(email!==ADMIN_EMAIL.toLowerCase() || password!==ADMIN_PASSWORD) return fail(res,401,"Invalid admin email or password.");
  res.json({ok:true,token:sign({role:"admin",email}),user:{role:"admin",email}});
});

app.post("/api/student/register", async(req,res)=>{
  const name=String(req.body.name||"").trim();
  const email=String(req.body.email||"").trim().toLowerCase();
  const password=String(req.body.password||"");
  const courseId=String(req.body.courseId||"");
  if(name.length<2 || name.length>80) return fail(res,400,"Enter a valid name.");
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(res,400,"Enter a valid email address.");
  if(password.length<8) return fail(res,400,"Password must be at least 8 characters.");
  const {data:course,error:ce}=await db.from("courses").select("id").eq("id",courseId).eq("is_active",true).maybeSingle();
  if(ce || !course) return fail(res,400,"This course is not available.");
  const password_hash=await bcrypt.hash(password,12);
  const {data:student,error}=await db.from("students").insert({name,email,password_hash,status:"active"}).select("id,name,email,status").single();
  if(error) return fail(res, error.code==="23505"?409:400, error.code==="23505"?"This email is already registered. Please log in.":"Could not create student account.");
  const {error:ee}=await db.from("enrollments").insert({student_id:student.id,course_id:courseId});
  if(ee) { await db.from("students").delete().eq("id",student.id); return fail(res,400,"Registration could not be completed."); }
  res.json({ok:true,token:sign({role:"student",id:student.id}),user:student});
});

app.post("/api/student/login",async(req,res)=>{
  const email=String(req.body.email||"").trim().toLowerCase(), password=String(req.body.password||"");
  const {data:student,error}=await db.from("students").select("*").eq("email",email).maybeSingle();
  if(error || !student || !(await bcrypt.compare(password,student.password_hash))) return fail(res,401,"Invalid email or password.");
  if(student.status!=="active") return fail(res,403,"Your account is suspended. Contact the administrator.");
  const user={id:student.id,name:student.name,email:student.email,status:student.status};
  res.json({ok:true,token:sign({role:"student",id:student.id}),user});
});
app.get("/api/student/me",auth,activeStudent,async(req,res)=>{
  const {data:student,error}=await db.from("students").select("id,name,email,status,created_at").eq("id",req.user.id).single();
  if(error) return fail(res,500,"Could not load profile.");
  const {data:enrollments}=await db.from("enrollments").select("id,created_at,courses(id,title,description)").eq("student_id",req.user.id).order("created_at",{ascending:false});
  res.json({ok:true,student,enrollments:enrollments||[]});
});
app.get("/api/courses",async(req,res)=>{
  const {data,error}=await db.from("courses").select("id,title,description,is_active").eq("is_active",true).order("created_at",{ascending:false});
  if(error) return fail(res,500,"Could not load courses.");
  res.json({ok:true,courses:data});
});
app.post("/api/student/enroll",auth,activeStudent,studentOnly,async(req,res)=>{
  const courseId=String(req.body.courseId||"");
  const {data:course}=await db.from("courses").select("id").eq("id",courseId).eq("is_active",true).maybeSingle();
  if(!course) return fail(res,404,"Course not found or unavailable.");
  const {error}=await db.from("enrollments").insert({student_id:req.user.id,course_id:courseId});
  if(error) return fail(res,error.code==="23505"?409:400,error.code==="23505"?"You are already registered for this course.":"Could not register.");
  res.json({ok:true,message:"Course registration successful."});
});

app.get("/api/admin/overview",auth,adminOnly,async(req,res)=>{
  const [c,s,e]=await Promise.all([
    db.from("courses").select("id,title,description,is_active,created_at",{count:"exact"}).order("created_at",{ascending:false}),
    db.from("students").select("id,name,email,status,created_at",{count:"exact"}).order("created_at",{ascending:false}),
    db.from("enrollments").select("id",{count:"exact",head:true})
  ]);
  if(c.error||s.error||e.error) return fail(res,500,"Could not load admin dashboard.");
  const courses=(c.data||[]).map(x=>({...x,student_count:0}));
  const {data:enrs}=await db.from("enrollments").select("course_id");
  for(const en of (enrs||[])){const found=courses.find(x=>x.id===en.course_id);if(found)found.student_count++;}
  res.json({ok:true,stats:{courses:c.count||0,students:s.count||0,registrations:e.count||0},courses,students:s.data||[]});
});
app.post("/api/admin/courses",auth,adminOnly,async(req,res)=>{
  const title=String(req.body.title||"").trim(),description=String(req.body.description||"").trim();
  if(title.length<2) return fail(res,400,"Course title is required.");
  const {data,error}=await db.from("courses").insert({title,description,is_active:true}).select().single();
  if(error) return fail(res,400,"Could not add course.");
  res.json({ok:true,course:data});
});
app.patch("/api/admin/courses/:id",auth,adminOnly,async(req,res)=>{
  const updates={};
  if(typeof req.body.title==="string") updates.title=req.body.title.trim();
  if(typeof req.body.description==="string") updates.description=req.body.description.trim();
  if(typeof req.body.is_active==="boolean") updates.is_active=req.body.is_active;
  const {data,error}=await db.from("courses").update(updates).eq("id",req.params.id).select().maybeSingle();
  if(error||!data) return fail(res,404,"Course not found or update failed.");
  res.json({ok:true,course:data});
});
app.delete("/api/admin/courses/:id",auth,adminOnly,async(req,res)=>{
  const {error}=await db.from("courses").delete().eq("id",req.params.id);
  if(error) return fail(res,400,"Could not delete course. Remove related registrations first or deactivate it.");
  res.json({ok:true});
});
app.get("/api/admin/courses/:id/students",auth,adminOnly,async(req,res)=>{
  const {data,error}=await db.from("enrollments").select("id,created_at,students(id,name,email,status,created_at)").eq("course_id",req.params.id).order("created_at",{ascending:false});
  if(error) return fail(res,500,"Could not load course students.");
  res.json({ok:true,students:(data||[]).map(x=>({...x.students,enrolled_at:x.created_at}))});
});
app.patch("/api/admin/students/:id/status",auth,adminOnly,async(req,res)=>{
  const status=req.body.status;
  if(!["active","suspended"].includes(status)) return fail(res,400,"Invalid status.");
  const {data,error}=await db.from("students").update({status}).eq("id",req.params.id).select("id,name,email,status").maybeSingle();
  if(error||!data) return fail(res,404,"Student not found.");
  res.json({ok:true,student:data});
});
app.get("/api/admin/students/:id",auth,adminOnly,async(req,res)=>{
  const {data:student,error}=await db.from("students").select("id,name,email,status,created_at").eq("id",req.params.id).maybeSingle();
  if(error||!student) return fail(res,404,"Student not found.");
  const {data:enrollments}=await db.from("enrollments").select("created_at,courses(id,title)").eq("student_id",req.params.id);
  res.json({ok:true,student,enrollments:enrollments||[]});
});


// Private one-to-one messaging between each student and the administrator.
app.get("/api/student/messages",auth,activeStudent,studentOnly,async(req,res)=>{
  const {data,error}=await db.from("messages").select("id,sender_role,body,created_at").eq("student_id",req.user.id).order("created_at",{ascending:true}).limit(300);
  if(error)return fail(res,500,"Could not load messages.");
  res.json({ok:true,messages:data||[]});
});
app.post("/api/student/messages",auth,activeStudent,studentOnly,async(req,res)=>{
  const body=String(req.body.body||"").trim();
  if(!body||body.length>3000)return fail(res,400,"Message must be between 1 and 3000 characters.");
  const {data,error}=await db.from("messages").insert({student_id:req.user.id,sender_role:"student",body}).select("id,sender_role,body,created_at").single();
  if(error)return fail(res,400,"Could not send message.");
  res.json({ok:true,message:data});
});
app.get("/api/admin/messages/conversations",auth,adminOnly,async(req,res)=>{
  const {data,error}=await db.from("messages").select("student_id,body,sender_role,created_at,students(id,name,email,status)").order("created_at",{ascending:false}).limit(1000);
  if(error)return fail(res,500,"Could not load conversations.");
  const seen=new Set(),conversations=[];
  for(const m of (data||[])){
    if(seen.has(m.student_id))continue;
    seen.add(m.student_id);
    conversations.push({student:m.students,last_message:m.body,last_sender:m.sender_role,last_at:m.created_at});
  }
  res.json({ok:true,conversations});
});
app.get("/api/admin/messages/:studentId",auth,adminOnly,async(req,res)=>{
  const {data:student,error:se}=await db.from("students").select("id,name,email,status").eq("id",req.params.studentId).maybeSingle();
  if(se||!student)return fail(res,404,"Student not found.");
  const {data,error}=await db.from("messages").select("id,sender_role,body,created_at").eq("student_id",req.params.studentId).order("created_at",{ascending:true}).limit(300);
  if(error)return fail(res,500,"Could not load messages.");
  res.json({ok:true,student,messages:data||[]});
});
app.post("/api/admin/messages/:studentId",auth,adminOnly,async(req,res)=>{
  const body=String(req.body.body||"").trim();
  if(!body||body.length>3000)return fail(res,400,"Message must be between 1 and 3000 characters.");
  const {data:student,error:se}=await db.from("students").select("id").eq("id",req.params.studentId).maybeSingle();
  if(se||!student)return fail(res,404,"Student not found.");
  const {data,error}=await db.from("messages").insert({student_id:req.params.studentId,sender_role:"admin",body}).select("id,sender_role,body,created_at").single();
  if(error)return fail(res,400,"Could not send reply.");
  res.json({ok:true,message:data});
});

// Course resources: videos and notes are stored in a private Supabase Storage bucket.
app.post("/api/admin/courses/:id/resources",auth,adminOnly,upload.single("file"),async(req,res)=>{
  if(!req.file) return fail(res,400,"Choose a video or notes file.");
  const kind=String(req.body.kind||"");
  if(!["video","notes"].includes(kind)) return fail(res,400,"Choose video or notes.");
  const mime=req.file.mimetype||"";
  const valid=kind==="video" ? mime.startsWith("video/") : (mime==="application/pdf" || mime.startsWith("text/") || mime.includes("officedocument") || mime==="application/msword");
  if(!valid) return fail(res,400,kind==="video"?"Please upload a video file.":"Please upload PDF or document notes.");
  const {data:course,error:ce}=await db.from("courses").select("id").eq("id",req.params.id).maybeSingle();
  if(ce||!course) return fail(res,404,"Course not found.");
  const safeName=req.file.originalname.replace(/[^a-zA-Z0-9._-]/g,"_").slice(-120);
  const path=`${req.params.id}/${Date.now()}-${safeName}`;
  const {error:se}=await db.storage.from("course-resources").upload(path,req.file.buffer,{contentType:mime,upsert:false});
  if(se) return fail(res,400,"Upload failed. Check Supabase Storage bucket setup.");
  const {data,error}=await db.from("course_resources").insert({course_id:req.params.id,title:String(req.body.title||req.file.originalname).slice(0,160),kind,storage_path:path,file_name:req.file.originalname,mime_type:mime}).select("id,title,kind,file_name,created_at").single();
  if(error){await db.storage.from("course-resources").remove([path]);return fail(res,400,"Could not save resource details.");}
  res.json({ok:true,resource:data});
});
app.get("/api/admin/courses/:id/resources",auth,adminOnly,async(req,res)=>{
  const {data,error}=await db.from("course_resources").select("id,title,kind,file_name,created_at").eq("course_id",req.params.id).order("created_at",{ascending:false});
  if(error)return fail(res,500,"Could not load resources.");
  res.json({ok:true,resources:data||[]});
});
app.delete("/api/admin/resources/:id",auth,adminOnly,async(req,res)=>{
  const {data,error}=await db.from("course_resources").select("id,storage_path").eq("id",req.params.id).maybeSingle();
  if(error||!data)return fail(res,404,"Resource not found.");
  const {error:re}=await db.storage.from("course-resources").remove([data.storage_path]);
  if(re)return fail(res,400,"Could not delete stored file.");
  const {error:de}=await db.from("course_resources").delete().eq("id",req.params.id);
  if(de)return fail(res,400,"Could not delete resource record.");
  res.json({ok:true});
});
app.get("/api/student/courses/:id/resources",auth,activeStudent,studentOnly,async(req,res)=>{
  const {data:enrollment,error:ee}=await db.from("enrollments").select("id").eq("student_id",req.user.id).eq("course_id",req.params.id).maybeSingle();
  if(ee||!enrollment)return fail(res,403,"You are not registered in this course.");
  const {data,error}=await db.from("course_resources").select("id,title,kind,file_name,storage_path,created_at").eq("course_id",req.params.id).order("created_at",{ascending:false});
  if(error)return fail(res,500,"Could not load course material.");
  const resources=[];
  for(const item of (data||[])){
    const {data:signed,error:se}=await db.storage.from("course-resources").createSignedUrl(item.storage_path,3600);
    if(!se&&signed)resources.push({id:item.id,title:item.title,kind:item.kind,file_name:item.file_name,url:signed.signedUrl});
  }
  res.json({ok:true,resources});
});

app.get("*",(req,res)=>res.sendFile(process.cwd()+"/public/index.html"));
const PORT=process.env.PORT||10000;
app.listen(PORT,()=>console.log(`SkillHub V5 running on port ${PORT}`));
