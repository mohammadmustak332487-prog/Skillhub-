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
app.use(express.json({ limit: "2mb" }));
app.use(express.static("public"));

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, APP_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
const missing = ["SUPABASE_URL","SUPABASE_SERVICE_ROLE_KEY","APP_SECRET","ADMIN_EMAIL","ADMIN_PASSWORD"].filter(k => !process.env[k]);
const db = SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY
  ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } }) : null;

const fail = (res, status, message) => res.status(status).json({ ok: false, message });
const sign = payload => jwt.sign(payload, APP_SECRET, { expiresIn: "7d" });
function auth(req, res, next) {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  try { req.user = jwt.verify(token, APP_SECRET); next(); }
  catch { return fail(res, 401, "Please log in again."); }
}
const adminOnly = (req,res,next) => req.user?.role === "admin" ? next() : fail(res,403,"Admin access required.");
const studentOnly = (req,res,next) => req.user?.role === "student" ? next() : fail(res,403,"Student access required.");
async function activeStudent(req,res,next) {
  if (req.user?.role !== "student") return fail(res,403,"Student access required.");
  const { data, error } = await db.from("students").select("id,status").eq("id",req.user.id).maybeSingle();
  if (error) return fail(res,500,"Could not verify student account.");
  if (!data || data.status !== "active") return fail(res,403,"Your account is suspended. Contact the administrator.");
  next();
}
app.get("/api/health",(req,res) => res.json({ok:true,app:"SkillHub",database:!!db,configured:!missing.length}));
app.use("/api",(req,res,next) => {
  if (missing.length) return fail(res,503,"Server setup incomplete. Configure the required Render environment variables.");
  if (!db) return fail(res,503,"Database is not configured.");
  next();
});

app.post("/api/admin/login",(req,res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  if (email !== String(ADMIN_EMAIL).toLowerCase() || password !== ADMIN_PASSWORD) return fail(res,401,"Invalid admin email or password.");
  res.json({ok:true,token:sign({role:"admin",email}),user:{role:"admin",email}});
});

app.post("/api/student/register",async(req,res) => {
  const name = String(req.body.name || "").trim(), email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || ""), courseId = String(req.body.courseId || "");
  if (name.length < 2 || name.length > 80) return fail(res,400,"Enter a valid name.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(res,400,"Enter a valid email address.");
  if (password.length < 8) return fail(res,400,"Password must be at least 8 characters.");
  const {data:course,error:ce} = await db.from("courses").select("id").eq("id",courseId).eq("is_active",true).maybeSingle();
  if (ce || !course) return fail(res,400,"This course is not available.");
  const password_hash = await bcrypt.hash(password,12);
  const {data:student,error} = await db.from("students").insert({name,email,password_hash,status:"active"}).select("id,name,email,status").single();
  if (error) return fail(res,error.code === "23505" ? 409 : 400,error.code === "23505" ? "This email is already registered. Please log in." : "Could not create student account.");
  const {error:ee} = await db.from("enrollments").insert({student_id:student.id,course_id:courseId});
  if (ee) { await db.from("students").delete().eq("id",student.id); return fail(res,400,"Registration could not be completed."); }
  res.json({ok:true,token:sign({role:"student",id:student.id}),user:student});
});
app.post("/api/student/login",async(req,res) => {
  const email = String(req.body.email || "").trim().toLowerCase(), password = String(req.body.password || "");
  const {data:student,error} = await db.from("students").select("*").eq("email",email).maybeSingle();
  if (error || !student || !(await bcrypt.compare(password,student.password_hash))) return fail(res,401,"Invalid email or password.");
  if (student.status !== "active") return fail(res,403,"Your account is suspended. Contact the administrator.");
  res.json({ok:true,token:sign({role:"student",id:student.id}),user:{id:student.id,name:student.name,email:student.email,status:student.status}});
});
app.get("/api/student/me",auth,activeStudent,async(req,res) => {
  const {data:student,error} = await db.from("students").select("id,name,email,status,created_at").eq("id",req.user.id).single();
  if (error) return fail(res,500,"Could not load profile.");
  const {data:enrollments,error:ee} = await db.from("enrollments").select("id,created_at,courses(id,title,description)").eq("student_id",req.user.id).order("created_at",{ascending:false});
  if (ee) return fail(res,500,"Could not load registrations.");
  res.json({ok:true,student,enrollments:enrollments || []});
});
app.get("/api/courses",async(req,res) => {
  const {data,error} = await db.from("courses").select("id,title,description,is_active").eq("is_active",true).order("created_at",{ascending:false});
  if (error) return fail(res,500,"Could not load courses.");
  res.json({ok:true,courses:data || []});
});
app.post("/api/student/enroll",auth,activeStudent,studentOnly,async(req,res) => {
  const courseId = String(req.body.courseId || "");
  const {data:course} = await db.from("courses").select("id").eq("id",courseId).eq("is_active",true).maybeSingle();
  if (!course) return fail(res,404,"Course not found or unavailable.");
  const {error} = await db.from("enrollments").insert({student_id:req.user.id,course_id:courseId});
  if (error) return fail(res,error.code === "23505" ? 409 : 400,error.code === "23505" ? "You are already registered for this course." : "Could not register.");
  res.json({ok:true,message:"Course registration successful."});
});

app.get("/api/admin/overview",auth,adminOnly,async(req,res) => {
  const [c,s,e] = await Promise.all([
    db.from("courses").select("id,title,description,is_active,created_at",{count:"exact"}).order("created_at",{ascending:false}),
    db.from("students").select("id,name,email,status,created_at",{count:"exact"}).order("created_at",{ascending:false}),
    db.from("enrollments").select("id",{count:"exact",head:true})
  ]);
  if (c.error || s.error || e.error) return fail(res,500,"Could not load admin dashboard.");
  const courses = (c.data || []).map(x => ({...x,student_count:0}));
  const {data:enrs} = await db.from("enrollments").select("course_id,students(id)");
  for (const en of (enrs || [])) { const found = courses.find(x => x.id === en.course_id); if (found) found.student_count++; }
  const {data:studentEnrollments} = await db.from("enrollments").select("student_id,courses(id,title)");
  const students = (s.data || []).map(st => ({...st, courses:(studentEnrollments || []).filter(x => x.student_id === st.id).map(x => x.courses).filter(Boolean)}));
  res.json({ok:true,stats:{courses:c.count || 0,students:s.count || 0,registrations:e.count || 0},courses,students});
});
app.post("/api/admin/courses",auth,adminOnly,async(req,res) => {
  const title = String(req.body.title || "").trim(), description = String(req.body.description || "").trim();
  if (title.length < 2) return fail(res,400,"Course title is required.");
  const {data,error} = await db.from("courses").insert({title,description,is_active:true}).select().single();
  if (error) return fail(res,400,"Could not add course.");
  res.json({ok:true,course:data});
});
app.patch("/api/admin/courses/:id",auth,adminOnly,async(req,res) => {
  const updates = {};
  if (typeof req.body.title === "string") updates.title = req.body.title.trim();
  if (typeof req.body.description === "string") updates.description = req.body.description.trim();
  if (typeof req.body.is_active === "boolean") updates.is_active = req.body.is_active;
  const {data,error} = await db.from("courses").update(updates).eq("id",req.params.id).select().maybeSingle();
  if (error || !data) return fail(res,404,"Course not found or update failed.");
  res.json({ok:true,course:data});
});
app.get("/api/admin/courses/:id/students",auth,adminOnly,async(req,res) => {
  const {data,error} = await db.from("enrollments").select("id,created_at,students(id,name,email,status,created_at)").eq("course_id",req.params.id).order("created_at",{ascending:false});
  if (error) return fail(res,500,"Could not load course students.");
  res.json({ok:true,students:(data || []).map(x => ({...x.students,enrolled_at:x.created_at}))});
});
app.patch("/api/admin/students/:id/status",auth,adminOnly,async(req,res) => {
  const status = req.body.status;
  if (!["active","suspended"].includes(status)) return fail(res,400,"Invalid status.");
  const {data,error} = await db.from("students").update({status}).eq("id",req.params.id).select("id,name,email,status").maybeSingle();
  if (error || !data) return fail(res,404,"Student not found.");
  res.json({ok:true,student:data});
});
app.get("/api/admin/students/:id",auth,adminOnly,async(req,res) => {
  const {data:student,error} = await db.from("students").select("id,name,email,status,created_at").eq("id",req.params.id).maybeSingle();
  if (error || !student) return fail(res,404,"Student not found.");
  const {data:enrollments} = await db.from("enrollments").select("created_at,courses(id,title)").eq("student_id",req.params.id);
  res.json({ok:true,student,enrollments:enrollments || []});
});

// Student/admin messages
app.get("/api/student/messages",auth,activeStudent,studentOnly,async(req,res) => {
  const {data,error} = await db.from("messages").select("id,sender_role,body,created_at").eq("student_id",req.user.id).order("created_at",{ascending:true}).limit(300);
  if (error) return fail(res,500,"Could not load messages.");
  res.json({ok:true,messages:data || []});
});
app.post("/api/student/messages",auth,activeStudent,studentOnly,async(req,res) => {
  const body = String(req.body.body || "").trim();
  if (!body || body.length > 3000) return fail(res,400,"Message must be between 1 and 3000 characters.");
  const {data,error} = await db.from("messages").insert({student_id:req.user.id,sender_role:"student",body}).select().single();
  if (error) return fail(res,400,"Could not send message.");
  res.json({ok:true,message:data});
});
app.get("/api/admin/messages/conversations",auth,adminOnly,async(req,res) => {
  const {data,error} = await db.from("messages").select("student_id,body,sender_role,created_at,students(id,name,email,status)").order("created_at",{ascending:false}).limit(1000);
  if (error) return fail(res,500,"Could not load conversations.");
  const seen = new Set(), conversations = [];
  for (const m of (data || [])) if (!seen.has(m.student_id)) { seen.add(m.student_id); conversations.push({student:m.students,last_message:m.body,last_sender:m.sender_role,last_at:m.created_at}); }
  res.json({ok:true,conversations});
});
app.get("/api/admin/messages/:studentId",auth,adminOnly,async(req,res) => {
  const {data:student,error:se} = await db.from("students").select("id,name,email,status").eq("id",req.params.studentId).maybeSingle();
  if (se || !student) return fail(res,404,"Student not found.");
  const {data,error} = await db.from("messages").select("id,sender_role,body,created_at").eq("student_id",req.params.studentId).order("created_at",{ascending:true}).limit(300);
  if (error) return fail(res,500,"Could not load messages.");
  res.json({ok:true,student,messages:data || []});
});
app.post("/api/admin/messages/:studentId",auth,adminOnly,async(req,res) => {
  const body = String(req.body.body || "").trim();
  if (!body || body.length > 3000) return fail(res,400,"Message must be between 1 and 3000 characters.");
  const {data:student,error:se} = await db.from("students").select("id").eq("id",req.params.studentId).maybeSingle();
  if (se || !student) return fail(res,404,"Student not found.");
  const {data,error} = await db.from("messages").insert({student_id:req.params.studentId,sender_role:"admin",body}).select().single();
  if (error) return fail(res,400,"Could not send reply.");
  res.json({ok:true,message:data});
});

// Private course video and notes uploads. Mock tests use their own endpoints below.
app.post("/api/admin/courses/:id/resources",auth,adminOnly,upload.single("file"),async(req,res) => {
  if (!req.file) return fail(res,400,"Choose a file.");
  const kind = String(req.body.kind || "");
  if (!["video","notes"].includes(kind)) return fail(res,400,"Choose video or notes.");
  const mime = req.file.mimetype || "";
  const valid = kind === "video" ? mime.startsWith("video/") :
    (mime === "application/pdf" || mime.startsWith("text/") || mime.includes("officedocument") || mime === "application/msword");
  if (!valid) return fail(res,400,kind === "video" ? "Please upload a video file." : "Please upload PDF or document notes.");
  const {data:course,error:ce} = await db.from("courses").select("id").eq("id",req.params.id).maybeSingle();
  if (ce || !course) return fail(res,404,"Course not found.");
  const safeName = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g,"_").slice(-120);
  const path = `${req.params.id}/${Date.now()}-${safeName}`;
  const {error:se} = await db.storage.from("course-resources").upload(path,req.file.buffer,{contentType:mime,upsert:false});
  if (se) return fail(res,400,"Upload failed. Check Supabase Storage bucket setup.");
  const {data,error} = await db.from("course_resources").insert({course_id:req.params.id,title:String(req.body.title || req.file.originalname).slice(0,160),kind,storage_path:path,file_name:req.file.originalname,mime_type:mime}).select("id,title,kind,file_name,created_at").single();
  if (error) { await db.storage.from("course-resources").remove([path]); return fail(res,400,"Could not save resource details."); }
  res.json({ok:true,resource:data});
});
app.get("/api/admin/courses/:id/resources",auth,adminOnly,async(req,res) => {
  const {data,error} = await db.from("course_resources").select("id,title,kind,file_name,created_at").eq("course_id",req.params.id).order("created_at",{ascending:false});
  if (error) return fail(res,500,"Could not load resources.");
  res.json({ok:true,resources:data || []});
});
app.delete("/api/admin/resources/:id",auth,adminOnly,async(req,res) => {
  const {data,error} = await db.from("course_resources").select("id,storage_path").eq("id",req.params.id).maybeSingle();
  if (error || !data) return fail(res,404,"Resource not found.");
  const {error:re} = await db.storage.from("course-resources").remove([data.storage_path]);
  if (re) return fail(res,400,"Could not delete stored file.");
  const {error:de} = await db.from("course_resources").delete().eq("id",req.params.id);
  if (de) return fail(res,400,"Could not delete resource record.");
  res.json({ok:true});
});
async function studentCourseAccess(req,res,next) {
  const {data,error} = await db.from("enrollments").select("id").eq("student_id",req.user.id).eq("course_id",req.params.id).maybeSingle();
  if (error || !data) return fail(res,403,"You are not registered in this course.");
  next();
}
app.get("/api/student/courses/:id/resources",auth,activeStudent,studentOnly,studentCourseAccess,async(req,res) => {
  const {data,error} = await db.from("course_resources").select("id,title,kind,file_name,storage_path,created_at").eq("course_id",req.params.id).order("created_at",{ascending:false});
  if (error) return fail(res,500,"Could not load course material.");
  const resources = [];
  for (const item of (data || [])) {
    const {data:signed,error:se} = await db.storage.from("course-resources").createSignedUrl(item.storage_path,3600);
    if (!se && signed) resources.push({id:item.id,title:item.title,kind:item.kind,file_name:item.file_name,url:signed.signedUrl,created_at:item.created_at});
  }
  res.json({ok:true,resources});
});

// Mock tests: question JSON is [{question, options:[...], answer:0}]. Answers are never sent to students.
app.post("/api/admin/courses/:id/tests",auth,adminOnly,async(req,res) => {
  const title = String(req.body.title || "").trim(), description = String(req.body.description || "").trim();
  let questions = req.body.questions;
  if (typeof questions === "string") { try { questions = JSON.parse(questions); } catch { return fail(res,400,"Questions must be valid JSON."); } }
  if (title.length < 2 || !Array.isArray(questions) || !questions.length) return fail(res,400,"Enter a title and at least one question.");
  if (questions.some(q => !q || typeof q.question !== "string" || !Array.isArray(q.options) || q.options.length < 2 || !Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.options.length)) return fail(res,400,"Each question needs question, options and a valid answer index.");
  const {data:course,error:ce} = await db.from("courses").select("id").eq("id",req.params.id).maybeSingle();
  if (ce || !course) return fail(res,404,"Course not found.");
  const {data,error} = await db.from("mock_tests").insert({course_id:req.params.id,title,description,questions,is_active:true}).select("id,title,description,is_active,created_at").single();
  if (error) return fail(res,400,"Could not save mock test. Run the SQL migration first.");
  res.json({ok:true,test:data});
});
app.get("/api/admin/courses/:id/tests",auth,adminOnly,async(req,res) => {
  const {data,error} = await db.from("mock_tests").select("id,title,description,is_active,created_at").eq("course_id",req.params.id).order("created_at",{ascending:false});
  if (error) return fail(res,500,"Could not load mock tests.");
  res.json({ok:true,tests:data || []});
});
app.patch("/api/admin/tests/:id",auth,adminOnly,async(req,res) => {
  const {data,error} = await db.from("mock_tests").update({is_active:!!req.body.is_active}).eq("id",req.params.id).select().maybeSingle();
  if (error || !data) return fail(res,404,"Mock test not found.");
  res.json({ok:true,test:data});
});
app.delete("/api/admin/tests/:id",auth,adminOnly,async(req,res) => {
  const {error} = await db.from("mock_tests").delete().eq("id",req.params.id);
  if (error) return fail(res,400,"Could not delete mock test.");
  res.json({ok:true});
});
app.get("/api/student/courses/:id/tests",auth,activeStudent,studentOnly,studentCourseAccess,async(req,res) => {
  const {data,error} = await db.from("mock_tests").select("id,title,description,questions,is_active,created_at").eq("course_id",req.params.id).eq("is_active",true).order("created_at",{ascending:false});
  if (error) return fail(res,500,"Could not load mock tests.");
  res.json({ok:true,tests:(data || []).map(t => ({...t,questions:t.questions.map(q => ({question:q.question,options:q.options}))}))});
});
app.post("/api/student/tests/:id/submit",auth,activeStudent,studentOnly,async(req,res) => {
  const {data:test,error:te} = await db.from("mock_tests").select("id,course_id,questions,is_active").eq("id",req.params.id).eq("is_active",true).maybeSingle();
  if (te || !test) return fail(res,404,"Mock test not found or inactive.");
  const {data:enrollment,error:ee} = await db.from("enrollments").select("id").eq("student_id",req.user.id).eq("course_id",test.course_id).maybeSingle();
  if (ee || !enrollment) return fail(res,403,"You are not registered in this course.");
  const answers = Array.isArray(req.body.answers) ? req.body.answers : [];
  const total = test.questions.length;
  const score = test.questions.reduce((n,q,i) => n + (Number(answers[i]) === Number(q.answer) ? 1 : 0),0);
  const {data,error} = await db.from("mock_test_attempts").insert({test_id:test.id,student_id:req.user.id,answers,score,total}).select("id,score,total,submitted_at").single();
  if (error) return fail(res,400,"Could not save your result. Run the SQL migration first.");
  res.json({ok:true,result:data});
});


// Gemini AI Assistant with automatic retry and optional fallback model

async function callGeminiModel(model, apiKey, contents) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

  let lastError = null;

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{
              text: "You are SkillHub's educational AI assistant. Help students understand academic topics safely and honestly. Explain clearly, step by step, using the language the student uses (Hindi or English). Support electronics, programming, mathematics and general study. Encourage learning. Never request passwords, API keys, home addresses or private information. If unsure, say so."
            }]
          },
          contents,
          generationConfig: {
            temperature: 0.6,
            maxOutputTokens: 2048
          }
        }),
        signal: AbortSignal.timeout(30000)
      });

      const result = await response.json().catch(() => ({}));

      if (response.ok) {
        const answer = (result.candidates?.[0]?.content?.parts || [])
          .map(part => part.text || "")
          .join("")
          .trim();

        if (answer) return { answer };
        lastError = "Gemini returned an empty response.";
      } else {
        const status = response.status;
        const message = result?.error?.message || "Unknown Gemini error";

        console.error(`Gemini ${model} error:`, status, message);

        lastError = message;

        // Retry temporary server overload errors.
        if (![500, 502, 503, 504].includes(status)) {
          return { error: message, status };
        }
      }
    } catch (error) {
      lastError = error.message || "Gemini request failed.";
      console.error(`Gemini ${model} request failed:`, lastError);
    }

    if (attempt < 2) {
      await new Promise(resolve =>
        setTimeout(resolve, 1000 * Math.pow(2, attempt))
      );
    }
  }

  return { error: lastError || "Gemini unavailable.", status: 503 };
}

app.post("/api/student/ai-chat", auth, activeStudent, studentOnly, async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    const primaryModel = String(
      process.env.GEMINI_MODEL || "gemini-3.8-flash"
    ).trim();

    const fallbackModel = String(
      process.env.GEMINI_FALLBACK_MODEL || ""
    ).trim();

    if (!apiKey) {
      return fail(res, 503, "Gemini API key is not configured.");
    }

    const validModel = model =>
      /^[a-zA-Z0-9._-]{1,100}$/.test(model);

    if (!validModel(primaryModel)) {
      return fail(res, 500, "Invalid Gemini model configuration.");
    }

    const message = String(req.body?.message || "").trim();

    if (!message || message.length > 4000) {
      return fail(res, 400, "Message must be between 1 and 4000 characters.");
    }

    const rawHistory = Array.isArray(req.body?.history)
      ? req.body.history
      : [];

    const history = rawHistory.slice(-10)
      .filter(item =>
        item &&
        ["user", "model"].includes(item.role) &&
        typeof item.text === "string"
      )
      .map(item => ({
        role: item.role,
        parts: [{ text: item.text.slice(0, 4000) }]
      }));

    while (history.length && history[0].role !== "user") {
      history.shift();
    }

    history.push({
      role: "user",
      parts: [{ text: message }]
    });

    // Try the primary model with automatic retries.
    let result = await callGeminiModel(
      primaryModel,
      apiKey,
      history
    );

    // If primary model fails, try the configured fallback model.
    if (
      !result.answer &&
      fallbackModel &&
      validModel(fallbackModel) &&
      fallbackModel !== primaryModel
    ) {
      console.log("Trying Gemini fallback model:", fallbackModel);

      result = await callGeminiModel(
        fallbackModel,
        apiKey,
        history
      );
    }

    if (!result.answer) {
      return fail(
        res,
        503,
        "Gemini is temporarily busy. Please try again shortly."
      );
    }

    res.json({
      ok: true,
      answer: result.answer
    });

  } catch (error) {
    console.error("Gemini AI route error:", error);

    return fail(
      res,
      500,
      "AI Assistant is temporarily unavailable."
    );
  }
});


// Editable About Us and Contact Us content, shared by both dashboards.
app.get("/api/site-pages",async(req,res) => {
  const {data,error} = await db.from("site_pages").select("page,content,updated_at");
  if (error) return fail(res,500,"Could not load website information. Run the SQL migration first.");
  res.json({ok:true,pages:data || []});
});
app.patch("/api/admin/site-pages/:page",auth,adminOnly,async(req,res) => {
  const page = req.params.page;
  if (!["about","contact"].includes(page)) return fail(res,400,"Invalid page.");
  const content = String(req.body.content || "").trim();
  if (content.length > 5000) return fail(res,400,"Content is too long.");
  const {data,error} = await db.from("site_pages").upsert({page,content,updated_at:new Date().toISOString()},{onConflict:"page"}).select().single();
  if (error) return fail(res,400,"Could not save page. Run the SQL migration first.");
  res.json({ok:true,page:data});
});

app.get("*",(req,res) => res.sendFile(process.cwd() + "/public/index.html"));
const PORT = process.env.PORT || 10000;
app.listen(PORT,() => console.log(`SkillHub running on port ${PORT}`));
