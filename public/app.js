let token=localStorage.getItem("sh_token")||"", role=localStorage.getItem("sh_role")||"", authMode="student", currentCourse=null, activeAdminChatStudent="", geminiRecognition=null;
let geminiHistory=[];
const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const jsq=s=>"'"+String(s??"").replace(/\\/g,"\\\\").replace(/'/g,"\\'").replace(/[\r\n]/g," ")+"'";
async function api(path,opts={}){const isForm=opts.body instanceof FormData;const r=await fetch("/api"+path,{...opts,headers:{...(isForm?{}:{"Content-Type":"application/json"}),...(token?{Authorization:"Bearer "+token}:{}),...(opts.headers||{})}});let d={};try{d=await r.json()}catch{}if(!r.ok)throw Error(d.message||"Request failed");return d}
function showAuth(mode,courseId=""){authMode=mode;$("auth").classList.remove("hidden");$("authTitle").textContent=mode==="admin"?"Admin Login":mode==="register"?"Student Registration":"Student Login";$("nameWrap").classList.toggle("hidden",mode!=="register");$("courseWrap").classList.toggle("hidden",mode!=="register");$("authSubmit").textContent=mode==="register"?"Create account & register":"Login";$("authSwitch").innerHTML=mode==="student"?'New student? <a href="#" onclick="showAuth(\'register\');return false">Create account</a>':mode==="register"?'Already registered? <a href="#" onclick="showAuth(\'student\');return false">Student login</a>':"";$("authMessage").textContent="";loadCourseOptions(courseId);$("auth").scrollIntoView({behavior:"smooth"})}
function hideAuth(){$("auth").classList.add("hidden")}
async function loadCourseOptions(selected=""){try{const {courses}=await api("/courses");$("authCourse").innerHTML=courses.map(c=>`<option value="${c.id}" ${c.id===selected?"selected":""}>${esc(c.title)}</option>`).join("")||"<option value=''>No courses available</option>"}catch(e){$("authCourse").innerHTML="<option value=''>Courses could not be loaded</option>"}}
$("authForm").addEventListener("submit",async e=>{e.preventDefault();$("authMessage").textContent="Please wait…";try{let body={email:$("authEmail").value,password:$("authPassword").value},path;if(authMode==="admin")path="/admin/login";else if(authMode==="register"){body.name=$("authName").value;body.courseId=$("authCourse").value;path="/student/register"}else path="/student/login";const d=await api(path,{method:"POST",body:JSON.stringify(body)});token=d.token;role=authMode==="admin"?"admin":"student";localStorage.setItem("sh_token",token);localStorage.setItem("sh_role",role);hideAuth();await openDashboard()}catch(err){$("authMessage").textContent=err.message}});
async function openDashboard(){$('dashboard').classList.remove('hidden');$('home').classList.add('hidden');$('siteHeader').classList.add('hidden');$('siteFooter').classList.add('hidden');$('dashTitle').textContent=role==='admin'?'Admin Dashboard':'Student Dashboard';$('dashEyebrow').textContent=role==='admin'?'ADMIN CONTROL CENTER':'MY LEARNING';$('userRole').textContent=role==='admin'?'Administrator':'Student';$('userAvatar').textContent=role==='admin'?'A':'S';const nav=role==='admin'?[['＋','Create Course','adminDashboard()'],['▦','My Courses','adminDashboard()'],['♙','Student List','showAdminStudentList()'],['✉','Messages','loadAdminConversations()'],['◎','About Us',"editSitePage('about')"],['☎','Contact Us',"editSitePage('contact')"]]:[['⌂','My Courses','studentDashboard()'],['✉','Messages','showStudentMessages()'],['✦','Gemini AI Assistant','showGeminiAssistant()'],['◎','About Us',"showSitePage('about')"],['☎','Contact Us',"showSitePage('contact')"]];$('sideNav').innerHTML=nav.map((n,i)=>`<button type="button" class="${i===0?'active':''}" onclick="${n[2]}"><span class="nav-ico">${n[0]}</span><span>${n[1]}</span></button>`).join('');try{if(role==='admin')await adminDashboard();else await studentDashboard()}catch(e){$('dashContent').innerHTML=`<p class="message">${esc(e.message)}</p>`}}
function logout(){token="";role="";currentCourse=null;localStorage.removeItem("sh_token");localStorage.removeItem("sh_role");$("dashboard").classList.add("hidden");$("home").classList.remove("hidden");$("siteHeader").classList.remove("hidden");$("siteFooter").classList.remove("hidden")}
async function loadCourses(){try{const {courses}=await api("/courses");$("courseGrid").innerHTML=courses.map(c=>`<article class="course"><span class="tag">AVAILABLE</span><h3>${esc(c.title)}</h3><p>${esc(c.description||"Explore this course and start learning.")}</p><button class="gold" onclick="showAuth('register','${c.id}')">Register</button></article>`).join("")||"<p class='muted'>No courses available yet.</p>"}catch(e){$("courseGrid").innerHTML=`<p class="muted">${esc(e.message)}</p>`}}
function tile(icon,title,onclick){return `<button class="course dashboard-tile" type="button" onclick="${onclick}"><span class="tag">${icon}</span><h3>${title}</h3></button>`}
function studentSection(title,content){$('dashContent').innerHTML=`<div class="section-head"><div><p class="eyebrow">${currentCourse?'MY COURSE':'STUDENT AREA'}</p><h2>${esc(title)}</h2></div><button class="ghost" onclick="${currentCourse?`openStudentCourse('${currentCourse.id}',${jsq(currentCourse.title)})`:'studentDashboard()'}">← Back</button></div><section id="courseSection" class="panel">${content}</section>`;return $('courseSection')}
function adminSection(title,content='Loading…'){const back=currentCourse?`adminOpenCourse('${currentCourse.id}')`:'adminDashboard()';$('dashContent').innerHTML=`<div class="section-head"><div><p class="eyebrow">${esc(currentCourse?.title||'ADMIN WORKSPACE')}</p><h2>${esc(title)}</h2></div><button class="ghost" onclick="${back}">← Back</button></div><section id="courseAdminSection" class="panel">${content}</section>`;return $('courseAdminSection') }
async function studentDashboard(){currentCourse=null;const d=await api("/student/me");$("dashContent").innerHTML=`<div class="panel"><h3>Welcome, ${esc(d.student.name)}</h3><p class="muted">${esc(d.student.email)}</p><span class="tag good">ACTIVE ACCOUNT</span></div><div class="section-head"><h2>My Registered Courses</h2></div><div class="grid">${d.enrollments.map(x=>`<article class="course"><span class="tag">REGISTERED</span><h3>${esc(x.courses?.title)}</h3><p>${esc(x.courses?.description||"Your course is ready.")}</p><button class="gold" onclick="openStudentCourse('${x.courses?.id}',${jsq(x.courses?.title)})">Open Course Dashboard →</button></article>`).join("")||"<p class='muted'>No courses registered.</p>"}</div><div class="panel"><h3>Explore more courses</h3><div id="moreCourses" class="grid">Loading…</div></div>`;const {courses}=await api("/courses");const ids=d.enrollments.map(x=>x.courses?.id);$("moreCourses").innerHTML=courses.filter(c=>!ids.includes(c.id)).map(c=>`<article class="course"><h3>${esc(c.title)}</h3><p>${esc(c.description)}</p><button class="gold" onclick="enroll('${c.id}')">Register for course</button></article>`).join("")||"<p class='muted'>You are registered in all available courses.</p>"}
async function enroll(id){try{await api("/student/enroll",{method:"POST",body:JSON.stringify({courseId:id})});await studentDashboard()}catch(e){alert(e.message)}}
async function openStudentCourse(id,title){currentCourse={id,title};$("dashContent").innerHTML=`<div class="section-head"><div><p class="eyebrow">MY COURSE</p><h2>${esc(title)}</h2></div><button class="ghost" onclick="studentDashboard()">← My Courses</button></div><div class="grid">${tile("📚","Study Material","showStudentMaterials()")}${tile("🎬","Uploaded Videos","showStudentResources('video')")}${tile("📄","Uploaded Notes","showStudentResources('notes')")}${tile("📝","Mock Test","showStudentTests()")}${tile("💬","Admin Message","showStudentMessages()")}${tile("✦","Gemini AI Assistant","showGeminiAssistant()")}${tile("ℹ️","About Us","showSitePage('about')")}${tile("☎️","Contact Us","showSitePage('contact')")}</div>`}
async function showStudentMaterials(){await showStudentResources("all")}
async function showStudentResources(kind){const el=studentSection(kind==="video"?"Uploaded Videos":kind==="notes"?"Uploaded Notes":"Study Material");el.innerHTML="Loading…";try{const d=await api("/student/courses/"+currentCourse.id+"/resources");const items=(d.resources||[]).filter(r=>kind==="all"||r.kind===kind);el.innerHTML=items.map(r=>`<div class="resource-row"><p><b>${esc(r.title)}</b></p><a class="gold" href="${r.url}" target="_blank" rel="noopener">${r.kind==="video"?"Open video":"Open notes"}</a></div>`).join("")||"<p class='muted'>Nothing uploaded here yet.</p>"}catch(e){el.textContent=e.message}}
async function showStudentTests(){const el=studentSection("Mock Tests","Loading…");try{const d=await api("/student/courses/"+currentCourse.id+"/tests");el.innerHTML=(d.tests||[]).map(t=>`<article class="course"><h4>${esc(t.title)}</h4><p>${esc(t.description)}</p><button class="gold" onclick="takeTest('${t.id}')">Start Test</button></article>`).join("")||"<p class='muted'>No mock test available.</p>"}catch(e){el.textContent=e.message}}
async function takeTest(id){try{const d=await api("/student/courses/"+currentCourse.id+"/tests");const t=d.tests.find(x=>x.id===id);if(!t)return;const host=studentSection(t.title,"Loading test…");let html=`<h3>${esc(t.title)}</h3><form id="mockTestForm">`;t.questions.forEach((q,i)=>{html+=`<fieldset><legend>${i+1}. ${esc(q.question)}</legend>${q.options.map((o,j)=>`<label class="test-option"><input type="radio" name="q${i}" value="${j}" required> ${esc(o)}</label>`).join("")}</fieldset>`});html+=`<button class="gold" type="submit">Submit Test</button></form><p id="testResult" class="message"></p>`;host.innerHTML=html;$("mockTestForm").onsubmit=async e=>{e.preventDefault();const answers=t.questions.map((q,i)=>Number(new FormData(e.target).get("q"+i)));try{const r=await api("/student/tests/"+id+"/submit",{method:"POST",body:JSON.stringify({answers})});$("testResult").textContent=`Your score: ${r.result.score} / ${r.result.total}`}catch(err){$("testResult").textContent=err.message}}}catch(e){alert(e.message)}}
async function showStudentMessages(){const el=studentSection("Messages",`<div id="studentMessages" class="chat-messages">Loading…</div><form id="studentMessageForm"><textarea id="studentMessageText" rows="3" maxlength="3000" required placeholder="Write your message…"></textarea><button class="gold">Send message</button></form><p id="studentMessageStatus" class="message"></p>`);await loadStudentMessages()}
function setGeminiPrompt(prompt){
  const input=$("geminiInput");
  if(!input)return;
  input.value=prompt;
  input.focus();
}

function showGeminiAssistant(){
  currentCourse=null;
  geminiHistory=[];
  const el=studentSection("Gemini AI Assistant",`
    <div class="gemini-overview">
      <div class="gemini-hero">
        <div class="gemini-hero-copy">
          <span class="gemini-kicker"><span class="gemini-spark">✦</span> GOOGLE GEMINI · SKILLHUB AI</span>
          <h2>Learn Smarter.<br><em>Grow Further.</em></h2>
          <p>Your personal study companion. Ask questions, understand difficult topics and build confidence — in Hindi or English.</p>
          <div class="gemini-hero-pills"><span>✦ Step-by-step learning</span><span>◉ Hindi & English</span><span>⌁ Study support</span></div>
        </div>
        <div class="gemini-orbit" aria-hidden="true"><div class="gemini-orbit-ring ring-a"></div><div class="gemini-orbit-ring ring-b"></div><div class="gemini-orbit-core">✦<small>AI</small></div><span class="orbit-chip chip-one">LEARN</span><span class="orbit-chip chip-two">CREATE</span></div>
      </div>

      <div class="gemini-section-heading"><div><span class="gemini-mini-label">YOUR LEARNING SPACE</span><h3>What would you like to explore?</h3></div><span class="gemini-live"><i></i> AI STUDY ASSISTANT</span></div>
      <div class="gemini-topic-grid">
        <button type="button" class="gemini-topic" onclick="setGeminiPrompt('Explain an electronics concept step by step with a simple example.')"><span class="gemini-topic-icon">⌁</span><b>Electronics</b><small>Circuits, components & concepts</small><span class="gemini-topic-arrow">↗</span></button>
        <button type="button" class="gemini-topic" onclick="setGeminiPrompt('Help me understand a programming concept with a beginner-friendly example.')"><span class="gemini-topic-icon">{ }</span><b>Programming</b><small>Code, logic & debugging concepts</small><span class="gemini-topic-arrow">↗</span></button>
        <button type="button" class="gemini-topic" onclick="setGeminiPrompt('Teach me a mathematics topic step by step and show a solved example.')"><span class="gemini-topic-icon">∑</span><b>Mathematics</b><small>Formulas & worked examples</small><span class="gemini-topic-arrow">↗</span></button>
        <button type="button" class="gemini-topic" onclick="setGeminiPrompt('Explain a science topic in simple language with an everyday example.')"><span class="gemini-topic-icon">◈</span><b>Science</b><small>Understand the how and why</small><span class="gemini-topic-arrow">↗</span></button>
      </div>

      <div class="gemini-section-heading gemini-suggest-head"><div><span class="gemini-mini-label">GET STARTED</span><h3>Try asking Gemini</h3></div></div>
      <div class="gemini-suggestions">
        <button type="button" onclick="setGeminiPrompt('Explain Ohm’s law with a simple example.')">“Explain Ohm’s law with a simple example.” <span>↗</span></button>
        <button type="button" onclick="setGeminiPrompt('Make a short revision plan for my next study session.')">“Make a short revision plan for my next study session.” <span>↗</span></button>
        <button type="button" onclick="setGeminiPrompt('Give me five practice questions on basic programming and explain the answers.')">“Give me five practice questions on basic programming.” <span>↗</span></button>
      </div>

      <div class="gemini-chat-panel">
        <div class="gemini-chat-title"><div class="gemini-chat-avatar">✦</div><div><b>Chat with Gemini</b><small>Your SkillHub learning assistant</small></div><span class="gemini-chat-status">READY TO HELP</span></div>
        <div id="geminiChat" class="chat-messages gemini-chat-messages"><div class="gemini-welcome"><span>✦</span><div><b>Namaste! Welcome to SkillHub AI.</b><p>Tell me what you are studying today. I can explain concepts, give examples and help you practise.</p></div></div></div>
        <form id="geminiForm" class="gemini-compose"><textarea id="geminiInput" rows="2" maxlength="4000" placeholder="Type a question or tap the microphone to speak…" required></textarea><div class="gemini-compose-actions"><button class="gemini-mic" id="geminiMic" type="button" onclick="startGeminiListening()" aria-label="Speak your question">🎙 <span>Speak</span></button><button class="gold gemini-send" id="geminiSend" type="submit">Send <span>✦</span></button></div></form>
        <div class="gemini-voice-settings"><label><input id="geminiVoiceReplies" type="checkbox" checked> 🔊 Read Gemini replies aloud</label><button type="button" class="gemini-stop-speaking" onclick="stopGeminiSpeaking()">Stop voice</button></div>
        <p id="geminiStatus" class="message gemini-status" aria-live="polite"></p>
        <p class="gemini-privacy-note">For your privacy, never enter passwords, API keys or personal contact details.</p>
      </div>
    </div>`);
  const input=el.querySelector("#geminiInput");
  if(input)input.focus();
}

function startGeminiListening(){
  const SpeechRecognition=window.SpeechRecognition||window.webkitSpeechRecognition;
  const status=$("geminiStatus"),mic=$("geminiMic"),input=$("geminiInput");
  if(!SpeechRecognition){if(status)status.textContent="Voice typing is not supported in this browser. Try Chrome or type your question.";return;}
  if(geminiRecognition){try{geminiRecognition.stop()}catch{}geminiRecognition=null;}
  const recognition=new SpeechRecognition();geminiRecognition=recognition;
  recognition.lang="hi-IN";recognition.interimResults=false;recognition.maxAlternatives=1;recognition.continuous=false;
  if(mic){mic.disabled=true;mic.classList.add("listening");mic.innerHTML="● <span>Listening…</span>";}
  if(status)status.textContent="Listening… Ab apna sawaal boliye.";
  recognition.onresult=event=>{const transcript=event.results?.[0]?.[0]?.transcript||"";if(transcript){input.value=(input.value?input.value+" ":"")+transcript;input.focus();if(status)status.textContent="Voice input added. Send dabakar Gemini ko bhejein.";}};
  recognition.onerror=event=>{if(status)status.textContent=event.error==="not-allowed"?"Microphone permission allow karein, phir dobara try karein.":"Voice input nahi ho paya. Aap type bhi kar sakte hain.";};
  recognition.onend=()=>{geminiRecognition=null;if(mic){mic.disabled=false;mic.classList.remove("listening");mic.innerHTML="🎙 <span>Speak</span>";}};
  try{recognition.start()}catch(error){if(status)status.textContent="Microphone start nahi ho paya. Dobara try karein.";if(mic){mic.disabled=false;mic.classList.remove("listening");mic.innerHTML="🎙 <span>Speak</span>";}}
}
function speakGeminiReply(text){
  if(!window.speechSynthesis||!window.SpeechSynthesisUtterance)return;
  window.speechSynthesis.cancel();const utterance=new SpeechSynthesisUtterance(text);
  utterance.lang=/[\u0900-\u097F]/.test(text)?"hi-IN":"en-IN";utterance.rate=0.96;utterance.pitch=1;
  window.speechSynthesis.speak(utterance);
}
function stopGeminiSpeaking(){if(window.speechSynthesis)window.speechSynthesis.cancel();}

async function sendGeminiMessage(){
  const input=$("geminiInput"),status=$("geminiStatus"),button=$("geminiSend"),chat=$("geminiChat");
  if(!input||!status||!button||!chat||button.disabled)return;
  const message=input.value.trim();
  if(!message)return;
  const previousHistory=geminiHistory.slice(-10);
  chat.insertAdjacentHTML("beforeend",`<div class="gemini-message gemini-user-message"><b>You</b><p>${esc(message)}</p></div>`);
  input.value="";button.disabled=true;status.textContent="Gemini is thinking…";chat.scrollTop=chat.scrollHeight;
  try{
    const result=await api("/student/ai-chat",{method:"POST",body:JSON.stringify({message,history:previousHistory})});
    geminiHistory=[...previousHistory,{role:"user",text:message},{role:"model",text:result.answer}].slice(-10);
    chat.insertAdjacentHTML("beforeend",`<div class="gemini-message gemini-ai-message"><b><span>✦</span> Gemini AI</b><p>${esc(result.answer)}</p><button type="button" class="gemini-read-aloud" onclick="speakGeminiReply(${JSON.stringify(result.answer).replace(/</g,'\\u003c')})">🔊 Read aloud</button></div>`);
    status.textContent="";
    if($("geminiVoiceReplies")?.checked)speakGeminiReply(result.answer);
  }catch(error){status.textContent=error.message||"Could not contact Gemini. Please try again.";input.value=message;}
  finally{button.disabled=false;chat.scrollTop=chat.scrollHeight;input.focus();}
}

async function loadStudentMessages(){try{const d=await api("/student/messages");renderMessages(d.messages,"studentMessages")}catch(e){const el=$("studentMessages");if(el)el.textContent=e.message}}
async function showSitePage(page){const el=studentSection(page==="about"?"About Us":"Contact Us","Loading…");try{const d=await api("/site-pages");const p=(d.pages||[]).find(x=>x.page===page);el.innerHTML=`<p>${esc(p?.content||"Information will be added soon.")}</p>`}catch(e){el.textContent=e.message}}
async function adminDashboard(){currentCourse=null;const d=await api('/admin/overview');$('dashContent').innerHTML=`<div class="section-head"><div><p class="eyebrow">ADMIN WORKSPACE</p><h2>Create Course</h2><p class="muted">Pehle course banayein, phir My Created Courses se uska management kholein.</p></div></div><section class="panel"><form id="addCourse"><label>Course title</label><input id="newTitle" placeholder="e.g. Web Development" required><label>Description</label><textarea id="newDesc" placeholder="Course ke baare mein likhein"></textarea><button class="gold">＋ Create Course</button></form><p id="courseMsg" class="message"></p></section><div class="section-head"><div><p class="eyebrow">YOUR COURSES</p><h2>My Created Courses</h2></div><span class="tag">${d.courses.length} courses</span></div><div class="grid">${d.courses.map(c=>`<article class="course"><span class="tag">${c.is_active?'ACTIVE':'INACTIVE'}</span><h3>${esc(c.title)}</h3><p>${esc(c.description||'Manage students and course content.')}</p><p class="muted small">${c.student_count} registered students</p><button class="gold" onclick="adminOpenCourse('${c.id}')">Open Course →</button><div class="rowline"><button class="ghost" onclick="editCourse('${c.id}',${jsq(c.title)},${jsq(c.description)})">Edit</button><button class="ghost" onclick="toggleCourse('${c.id}',${!c.is_active})">${c.is_active?'Deactivate':'Activate'}</button></div></article>`).join('')||'<p class="muted">Abhi koi course create nahi hua.</p>'}</div><div class="stats"><div class="stat"><span class="muted">Courses</span><strong>${d.stats.courses}</strong></div><div class="stat"><span class="muted">Students</span><strong>${d.stats.students}</strong></div><div class="stat"><span class="muted">Registrations</span><strong>${d.stats.registrations}</strong></div></div>`}
function showAdminStudentList(){api('/admin/overview').then(d=>{$('dashContent').innerHTML=`<div class="section-head"><h2>All Students</h2></div><input id="studentSearch" placeholder="Search student name or email" oninput="filterStudents()"><div id="studentList">${d.students.map(studentRow).join('')||'No students registered yet.'}</div>`}).catch(e=>$('dashContent').textContent=e.message)}
async function adminOpenCourse(id,title){try{if(!title){const d=await api('/admin/overview');title=(d.courses||[]).find(c=>c.id===id)?.title||'Course'}currentCourse={id,title};$('dashContent').innerHTML=`<div class="section-head"><div><p class="eyebrow">COURSE MANAGEMENT</p><h2>${esc(title)}</h2></div><button class="ghost" onclick="adminDashboard()">← My Courses</button></div><div class="grid" id="adminCourseTiles">${tile("👥","Registered Students","courseStudents()")}${tile("🎬","Upload Video","adminUpload('video')")}${tile("📄","Upload Notes","adminUpload('notes')")}${tile("📝","Upload Mock Test","adminCreateTest()")}${tile("📦","Manage Uploads","adminListResources()")}${tile("📋","Manage Mock Tests","adminListTests()")}${tile("✉️","Message Students","loadAdminConversations()")}${tile("◎","About Us","editSitePage('about')")}${tile("☎","Contact Us","editSitePage('contact')")}</div><div id="courseAdminSection" class="panel"><p class="muted">Course ke section par tap karein.</p></div>`}catch(e){$('dashContent').innerHTML=`<p class="message">${esc(e.message)}</p>`}}
function studentRow(s){const names=(s.courses||[]).map(c=>c.title).filter(Boolean).join(', ')||(currentCourse?.title||'Not enrolled');return `<div class="student" data-search="${esc((s.name+' '+s.email+' '+names).toLowerCase())}"><div class="rowline"><div><b>${esc(s.name)}</b><p class="muted small">${esc(s.email)}</p><p class="small"><b>Course:</b> ${esc(names)}</p></div><span class="tag ${s.status==='active'?'good':'danger'}">${esc(s.status)}</span></div><button class="ghost" onclick="studentDetails('${s.id}')">Details / Suspend</button></div>`}
function filterStudents(){const q=$("studentSearch").value.toLowerCase();document.querySelectorAll("#studentList .student").forEach(x=>x.style.display=x.dataset.search.includes(q)?"block":"none")}
async function courseStudents(){const el=adminSection("Registered Students");el.innerHTML="<p>Loading students…</p>";try{const d=await api("/admin/courses/"+currentCourse.id+"/students");el.innerHTML=`<h3>Registered Students (${d.students.length})</h3>${d.students.map(studentRow).join("")||"<p>No registrations yet.</p>"}`}catch(e){el.textContent=e.message}}
async function studentDetails(id){try{const d=await api("/admin/students/"+id);const target=adminSection("Student Details");target.innerHTML=`<h3>Student Details</h3><p><b>Name:</b> ${esc(d.student.name)}</p><p><b>Email:</b> ${esc(d.student.email)}</p><p><b>Status:</b> ${esc(d.student.status)}</p><h4>Registered Courses</h4>${d.enrollments.map(x=>`<p>${esc(x.courses?.title)}</p>`).join("")}<button class="${d.student.status==="active"?"danger":"gold"}" onclick="setStudentStatus('${id}','${d.student.status==="active"?"suspended":"active"}')">${d.student.status==="active"?"Suspend Student":"Activate Student"}</button><button class="ghost" onclick="adminDashboard()">Back to Admin</button>`}catch(e){alert(e.message)}}
async function setStudentStatus(id,status){if(!confirm("Confirm "+status+" student?"))return;try{await api("/admin/students/"+id+"/status",{method:"PATCH",body:JSON.stringify({status})});await studentDetails(id)}catch(e){alert(e.message)}}
async function adminUpload(kind){const el=adminSection(kind==="video"?"Upload Video":"Upload Notes",`<form id="resourceForm"><label>Title</label><input name="title" required><label>Select ${kind==="video"?"video":"PDF / document"}</label><input name="file" type="file" ${kind==="video"?'accept="video/*"':'accept=".pdf,.doc,.docx,.txt"'} required><button class="gold">Upload ${kind==="video"?"Video":"Notes"}</button></form><p id="uploadStatus" class="message"></p>`);$("resourceForm").onsubmit=async e=>{e.preventDefault();const f=e.target.elements.file.files[0],data=new FormData();data.append("file",f);data.append("kind",kind);data.append("title",e.target.elements.title.value);$("uploadStatus").textContent="Uploading…";try{await api("/admin/courses/"+currentCourse.id+"/resources",{method:"POST",body:data});$("uploadStatus").textContent="Uploaded successfully."}catch(err){$("uploadStatus").textContent=err.message}}}
async function adminListResources(){const el=adminSection("Manage Uploads");el.innerHTML="<p>Loading uploads…</p>";try{const d=await api("/admin/courses/"+currentCourse.id+"/resources");el.innerHTML=`<h3>Uploaded Videos and Notes</h3>${d.resources.map(r=>`<div class="resource-row">${r.kind==="video"?"🎬":"📄"} ${esc(r.title)} <button class="danger" onclick="deleteResource('${r.id}')">Delete</button></div>`).join("")||"No uploads yet."}`}catch(e){el.textContent=e.message}}
async function deleteResource(id){if(!confirm("Delete this file?"))return;try{await api("/admin/resources/"+id,{method:"DELETE"});adminListResources()}catch(e){alert(e.message)}}
function adminCreateTest(){adminSection("Upload Mock Test",`<form id="createTest"><label>Test title</label><input name="title" required><label>Description</label><textarea name="description"></textarea><label>Questions JSON</label><textarea name="questions" rows="9" required placeholder='[{"question":"2 + 2?","options":["3","4","5"],"answer":1}]'></textarea><p class="muted small">answer mein correct option ka index likhein: pehla option 0, doosra 1.</p><button class="gold">Save Mock Test</button></form><p id="testStatus" class="message"></p>`);$("createTest").onsubmit=async e=>{e.preventDefault();const f=e.target;try{const questions=JSON.parse(f.questions.value);await api("/admin/courses/"+currentCourse.id+"/tests",{method:"POST",body:JSON.stringify({title:f.title.value,description:f.description.value,questions})});$("testStatus").textContent="Mock test saved."}catch(err){$("testStatus").textContent=err.message}}}
async function adminListTests(){const el=adminSection("Manage Mock Tests");el.innerHTML="<p>Loading tests…</p>";try{const d=await api("/admin/courses/"+currentCourse.id+"/tests");el.innerHTML=`<h3>Mock Tests</h3>${d.tests.map(t=>`<div class="resource-row"><b>${esc(t.title)}</b><span>${t.is_active?"Active":"Inactive"}</span><button class="ghost" onclick="toggleTest('${t.id}',${!t.is_active})">${t.is_active?"Deactivate":"Activate"}</button><button class="danger" onclick="deleteTest('${t.id}')">Delete</button></div>`).join("")||"No mock tests yet."}`}catch(e){el.textContent=e.message}}
async function toggleTest(id,is_active){try{await api("/admin/tests/"+id,{method:"PATCH",body:JSON.stringify({is_active})});adminListTests()}catch(e){alert(e.message)}}
async function deleteTest(id){if(!confirm("Delete mock test?"))return;try{await api("/admin/tests/"+id,{method:"DELETE"});adminListTests()}catch(e){alert(e.message)}}
async function editSitePage(page){const el=adminSection(page==="about"?"About Us":"Contact Us");try{const d=await api("/site-pages"),p=(d.pages||[]).find(x=>x.page===page);el.innerHTML=`<h3>Edit ${page==="about"?"About Us":"Contact Us"}</h3><form id="sitePageForm"><textarea name="content" rows="8" maxlength="5000">${esc(p?.content||"")}</textarea><button class="gold">Save</button></form><p id="pageStatus" class="message"></p>`;$("sitePageForm").onsubmit=async e=>{e.preventDefault();try{await api("/admin/site-pages/"+page,{method:"PATCH",body:JSON.stringify({content:e.target.content.value})});$("pageStatus").textContent="Saved successfully."}catch(err){$("pageStatus").textContent=err.message}}}catch(e){el.textContent=e.message}}
async function loadAdminConversations(){const el=adminSection("Message Students");if(!el)return;try{const d=await api('/admin/overview');el.innerHTML=`<h3>Message a Student</h3><p class="muted">Student select karke direct message bhejein.</p>${d.students.map(s=>`<button class="ghost student-message-choice" onclick="openAdminChat('${s.id}')"><b>${esc(s.name)}</b> — ${esc(s.email)} <span class="tag ${s.status==='active'?'good':'danger'}">${esc(s.status)}</span></button>`).join('')||'No students registered yet.'}<div id="adminChat"></div>`}catch(e){el.textContent=e.message}}
async function openAdminChat(id){activeAdminChatStudent=id;let el=$("adminChat");if(!el){const host=$("courseAdminSection")||$("dashContent");host.innerHTML='<div id="adminChat"></div>';el=$("adminChat");}try{const d=await api("/admin/messages/"+id);el.innerHTML=`<h4>${esc(d.student.name)}</h4><div class="chat-messages">${d.messages.map(m=>`<p><b>${m.sender_role}:</b> ${esc(m.body)}</p>`).join("")}</div><form id="adminReply"><textarea name="body" required maxlength="3000"></textarea><button class="gold">Send Reply</button></form>`;$("adminReply").onsubmit=async e=>{e.preventDefault();try{await api("/admin/messages/"+id,{method:"POST",body:JSON.stringify({body:e.target.body.value})});openAdminChat(id)}catch(err){alert(err.message)}}}catch(e){el.textContent=e.message}}
async function editCourse(id,title,description){const t=prompt("Course title",title);if(t===null)return;const d=prompt("Description",description);if(d===null)return;try{await api("/admin/courses/"+id,{method:"PATCH",body:JSON.stringify({title:t,description:d})});await adminDashboard()}catch(e){alert(e.message)}}
async function toggleCourse(id,is_active){try{await api("/admin/courses/"+id,{method:"PATCH",body:JSON.stringify({is_active})});await adminDashboard()}catch(e){alert(e.message)}}
document.addEventListener("submit",async e=>{const f=e.target;if(f.id==="addCourse"){e.preventDefault();const msg=$("courseMsg");try{await api("/admin/courses",{method:"POST",body:JSON.stringify({title:$("newTitle").value,description:$("newDesc").value})});msg.textContent="Course added.";await adminDashboard()}catch(err){msg.textContent=err.message}}if(f.id==="studentMessageForm"){e.preventDefault();try{await api("/student/messages",{method:"POST",body:JSON.stringify({body:$("studentMessageText").value})});$("studentMessageText").value="";$("studentMessageStatus").textContent="Sent.";loadStudentMessages()}catch(err){$("studentMessageStatus").textContent=err.message}}if(f.id==="geminiForm"){e.preventDefault();sendGeminiMessage()}});
if(token&&role)openDashboard().catch(()=>logout());
function renderMessages(messages, containerId) {
  const el = document.getElementById(containerId);
  if (!el) return;

  if (!Array.isArray(messages) || messages.length === 0) {
    el.innerHTML = '<p class="muted">No messages yet. Start a conversation.</p>';
    return;
  }

  el.innerHTML = messages.map(m => {
    const mine = m.sender_role === "student";

    return `
      <div class="resource" style="
        margin:10px 0;
        padding:12px;
        border-radius:12px;
        text-align:${mine ? "right" : "left"};
      ">
        <div style="font-size:12px;opacity:.7;margin-bottom:5px">
          ${mine ? "You" : "Admin"}
        </div>
        <div>${esc(m.body)}</div>
        <small style="opacity:.6">
          ${new Date(m.created_at).toLocaleString()}
        </small>
      </div>
    `;
  }).join("");
}
