"use strict";
(() => {
  const questions = window.STD4_QUESTIONS;
  const sourceImages = window.STD4_IMAGES;
  const counts = window.STD4_COUNTS;
  const groups = "ABCDEFGHIJKLMNOPQR".split("");
  const petIcons = ["🐉","🦊","🐺","🦅","🐯","🦁","🐼","🦄","🐲","🐈","🐕","🦉","🦇","🐧","🐙","🦖","🤖","👻"];
  const groupStart = {};
  questions.forEach((q, i) => { if (groupStart[q.s] === undefined) groupStart[q.s] = i; });

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const keys = {left:false,right:false,jump:false,attack:false,skill:false};

  let width = innerWidth, height = innerHeight, dpr = 1;
  let running = false, quizOpen = false, last = 0, camera = 0;
  let index = 0, currentGroup = "A", groupStartIndex = 0;
  let worldWidth = 3000, hp = 100, coins = 0, kills = 0;
  let firstCorrect = 0, firstTried = false, currentEnemy = null;
  let player, enemies = [], platforms = [], particles = [], slashes = [];
  let musicOn = true, audioContext = null, musicTimer = null, musicStep = 0;
  let wrongs = JSON.parse(localStorage.getItem("std4WrongBook") || "[]");
  let pets = JSON.parse(localStorage.getItem("std4Pets") || "[]");

  function resize() {
    width = innerWidth; height = innerHeight; dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = width * dpr; canvas.height = height * dpr;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    if (player && !running) player.y = ground() - player.h;
  }
  addEventListener("resize", resize);
  resize();

  function audio() {
    try {
      audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
      if (audioContext.state === "suspended") audioContext.resume();
      return audioContext;
    } catch { return null; }
  }
  function tone(freq, duration=.08, type="sine", gain=.035, delay=0) {
    if (!musicOn) return;
    const ac = audio(); if (!ac) return;
    const osc = ac.createOscillator(), vol = ac.createGain();
    osc.type = type; osc.frequency.value = freq; vol.gain.value = gain;
    osc.connect(vol); vol.connect(ac.destination);
    const start = ac.currentTime + delay;
    osc.start(start); vol.gain.exponentialRampToValueAtTime(.001, start + duration); osc.stop(start + duration);
  }
  function startMusic() {
    clearInterval(musicTimer);
    const notes = [261,329,392,523,392,329,293,349,440,587,440,349];
    musicTimer = setInterval(() => {
      if (!running || quizOpen || !musicOn) return;
      const n = notes[musicStep++ % notes.length];
      tone(n,.18,"triangle",.017);
      if (musicStep % 4 === 0) tone(n/2,.25,"sine",.008,.02);
    },240);
  }

  function ground() { return height - 100; }
  function toast(text) {
    const el = document.getElementById("toast");
    el.textContent = text; el.classList.add("show");
    clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.remove("show"), 900);
  }
  function normalize(value) {
    return String(value || "").toLowerCase().replace(/[\s，,。.：:；;（）()]/g, "");
  }
  function save() {
    localStorage.setItem("std4WrongBook", JSON.stringify(wrongs));
    localStorage.setItem("std4Pets", JSON.stringify(pets));
  }
  function addWrong(q, chosen) {
    wrongs.unshift({s:q.s,n:q.n,q:q.prompt,chosen,answer:q.answer});
    wrongs = wrongs.slice(0,100); save();
  }

  function buildGroup(group) {
    currentGroup = group;
    index = groupStart[group];
    groupStartIndex = index;
    hp = 100; coins = 0; kills = 0; firstCorrect = 0; camera = 0;
    running = true; quizOpen = false;
    player = {x:80,y:ground()-58,w:42,h:58,vx:0,vy:0,on:true,dir:1,attackCd:0,skillCd:0,inv:0};
    const count = counts[group];
    worldWidth = Math.max(2400, count * 330 + 700);
    enemies = []; platforms = []; particles = []; slashes = [];
    for (let i=0;i<count;i++) {
      const boss = i === count-1;
      enemies.push({
        x:330+i*330,y:0,w:boss?72:46,h:boss?66:40,
        hp:boss?90:38,maxHp:boss?90:38,alive:true,boss,
        qi:groupStartIndex+i,vx:i%2?28:-28,phase:Math.random()*6,triggered:false
      });
      if (i%2) platforms.push({x:350+i*330,y:ground()-120-(i%3)*40,w:170,h:18});
    }
    updateHud(); startMusic();
  }

  function updateHud() {
    document.getElementById("hpText").textContent = Math.ceil(hp);
    document.getElementById("hpFill").style.width = hp + "%";
    document.getElementById("coins").textContent = coins;
    document.getElementById("kills").textContent = kills;
    document.getElementById("petCount").textContent = pets.length;
    const done = Math.max(0,index-groupStartIndex);
    document.getElementById("stage").textContent = currentGroup + "组";
    document.getElementById("progress").textContent = done + " / " + counts[currentGroup];
    document.getElementById("progFill").style.width = (done/counts[currentGroup]*100) + "%";
  }

  function floorY(x, feetY) {
    let y = ground();
    for (const p of platforms) if (x>p.x && x<p.x+p.w && feetY<=p.y+20) y = Math.min(y,p.y);
    return y;
  }
  function burst(x,y,n,type) {
    for (let i=0;i<n;i++) particles.push({x,y,vx:(Math.random()-.5)*230,vy:(Math.random()-.8)*230,life:.5+Math.random()*.5,size:3+Math.random()*5,type});
  }
  function attack() {
    if (player.attackCd>0 || quizOpen) return;
    player.attackCd=.25; tone(130,.08,"sawtooth",.05);
    slashes.push({x:player.x+20,y:player.y+28,vx:player.dir*430,life:.15});
    for (const e of enemies) {
      if (e.alive && !e.triggered && Math.abs(e.x-player.x)<105) {
        e.hp-=18; burst(e.x,e.y,7,"hit");
        if (e.hp<=0) {e.hp=0;e.triggered=true;setTimeout(()=>openQuiz(e),160);}
        break;
      }
    }
  }
  function skill() {
    if (player.skillCd>0 || quizOpen) return;
    player.skillCd=4; tone(220,.15,"sawtooth",.04); tone(660,.18,"triangle",.04,.07);
    for (const e of enemies) if (e.alive&&!e.triggered&&Math.abs(e.x-player.x)<230) {
      e.hp-=30; burst(e.x,e.y,16,"skill");
      if (e.hp<=0) {e.hp=0;e.triggered=true;setTimeout(()=>openQuiz(e),160);}
    }
  }
  function hurt(sourceX) {
    if (player.inv>0 || quizOpen) return;
    hp=Math.max(0,hp-12);player.inv=1;player.vx=player.x<sourceX?-180:180;player.vy=-220;
    if (hp===0) showRevive();
    updateHud();
  }

  function renderImages(ids, element) {
    element.innerHTML="";
    ids.forEach(id => {
      const img=document.createElement("img");
      img.src=sourceImages[id];img.alt="原DOC题目图片";element.appendChild(img);
    });
  }
  function renderQuestion(q, mode) {
    const revive = mode === "revive";
    renderImages(q.imageIds, document.getElementById(revive?"reviveImages":"qImages"));
    if (!revive) {
      document.getElementById("qIntro").innerHTML=q.intro?`<div class="source-intro">${q.intro}</div>`:"";
      document.getElementById("qText").innerHTML=q.prompt;
      document.getElementById("qMeta").textContent=`${q.s}组 第${q.n}题`;
      document.getElementById("qTotal").textContent="原DOC题目";
    } else {
      document.getElementById("reviveQ").innerHTML=q.prompt;
    }
    const optionBox=document.getElementById(revive?"reviveOpts":"opts");
    const answerRow=document.getElementById(revive?"reviveInput":"textAnswer");
    optionBox.innerHTML="";
    if (q.options.length) {
      answerRow.classList.add("hidden");
      q.options.forEach((option,i)=>{
        const button=document.createElement("button");
        button.className="option";
        button.textContent=String.fromCharCode(65+i)+". "+option;
        button.onclick=()=>revive?gradeRevive(q,String.fromCharCode(65+i),button):gradeQuiz(q,String.fromCharCode(65+i),button);
        optionBox.appendChild(button);
      });
    } else {
      answerRow.classList.remove("hidden");
      document.getElementById(revive?"reviveAnswer":"answerInput").value="";
    }
  }
  function openQuiz(enemy) {
    quizOpen=true;running=false;currentEnemy=enemy;firstTried=false;
    const q=questions[enemy.qi];renderQuestion(q,"quiz");
    document.getElementById("feedback").textContent="";
    document.getElementById("quiz").classList.add("show");
  }
  function isCorrect(q,value) {
    if (q.options.length) return normalize(value.replace(".",""))===normalize(q.answer.replace(".",""));
    const v=normalize(value),a=normalize(q.answer);
    return v.length>0&&(a.includes(v)||v.includes(a));
  }
  function gradeQuiz(q,value,button) {
    const correct=isCorrect(q,value);
    if (!firstTried) {firstTried=true;if(correct)firstCorrect++;}
    if (correct) {
      button?.classList.add("correct");hp=Math.min(100,hp+20);coins+=10;kills++;currentEnemy.alive=false;
      document.getElementById("feedback").textContent="答对！回血20，继续前进。";
      setTimeout(()=>{
        index++;document.getElementById("quiz").classList.remove("show");quizOpen=false;
        if (index>=groupStartIndex+counts[currentGroup]) finishGroup();
        else {running=true;player.x=currentEnemy.x+90;updateHud();}
      },650);
    } else {
      button?.classList.add("wrong");hp=Math.max(0,hp-15);addWrong(q,value);
      document.getElementById("feedback").textContent="答错，扣15 HP。参考答案来自原答案DOC。";
      updateHud();
      if (hp===0) {document.getElementById("quiz").classList.remove("show");showRevive();}
      else setTimeout(()=>button?.classList.remove("wrong"),400);
    }
  }
  document.getElementById("submitAnswer").onclick=()=>gradeQuiz(questions[currentEnemy.qi],document.getElementById("answerInput").value,null);

  function showRevive() {
    running=false;quizOpen=true;
    const q=questions[Math.floor(Math.random()*questions.length)];
    window.reviveQuestion=q;renderQuestion(q,"revive");
    document.getElementById("reviveFeedback").textContent="";
    document.getElementById("revive").classList.add("show");
  }
  function gradeRevive(q,value,button) {
    if (isCorrect(q,value)) {
      button?.classList.add("correct");hp=50;quizOpen=false;running=true;
      document.getElementById("reviveFeedback").textContent="复活成功，恢复50 HP。";
      setTimeout(()=>document.getElementById("revive").classList.remove("show"),500);updateHud();
    } else {
      button?.classList.add("wrong");addWrong(q,value);
      document.getElementById("reviveFeedback").textContent="答错，继续作答。";
      setTimeout(()=>button?.classList.remove("wrong"),400);
    }
  }
  document.getElementById("reviveSubmit").onclick=()=>gradeRevive(window.reviveQuestion,document.getElementById("reviveAnswer").value,null);

  function finishGroup() {
    running=false;clearInterval(musicTimer);
    const rate=Math.round(firstCorrect/counts[currentGroup]*100);
    if (rate>=80&&!pets.includes(currentGroup)) {pets.push(currentGroup);save();}
    const ranks=JSON.parse(localStorage.getItem("std4Ranks")||"[]");
    ranks.push({name:document.getElementById("name").textContent,group:currentGroup,rate,kills,coins,pets:pets.length});
    ranks.sort((a,b)=>b.rate-a.rate||b.kills-a.kills);
    localStorage.setItem("std4Ranks",JSON.stringify(ranks.slice(0,20)));
    document.getElementById("endingTitle").textContent=`${currentGroup}组完成：${rate}%`;
    document.getElementById("endingText").innerHTML=rate>=80
      ?`达到80%，获得宠物 ${petIcons[groups.indexOf(currentGroup)]}。以后进入本组会跟随并自动攻击。`
      :"未达到80%，本组暂时没有获得宠物。";
    document.getElementById("ending").classList.add("show");updateHud();
  }

  function update(dt) {
    if (!running||quizOpen||!player) return;
    player.attackCd=Math.max(0,player.attackCd-dt);player.skillCd=Math.max(0,player.skillCd-dt);player.inv=Math.max(0,player.inv-dt);
    let acceleration=0;
    if(keys.left){acceleration=-600;player.dir=-1}
    if(keys.right){acceleration=600;player.dir=1}
    player.vx+=acceleration*dt;player.vx*=Math.pow(.001,dt);player.vx=Math.max(-245,Math.min(245,player.vx));
    if(keys.jump&&player.on){player.vy=-510;player.on=false;keys.jump=false;tone(360,.08,"square",.03)}
    if(keys.attack){attack();keys.attack=false}
    if(keys.skill){skill();keys.skill=false}
    player.vy+=1150*dt;player.x+=player.vx*dt;player.y+=player.vy*dt;
    const floor=floorY(player.x+20,player.y+58);
    if(player.y+58>=floor&&player.vy>=0){player.y=floor-58;player.vy=0;player.on=true}else player.on=false;
    player.x=Math.max(20,Math.min(worldWidth-60,player.x));

    const hasPet=pets.includes(currentGroup);
    for(const e of enemies){
      if(!e.alive||e.triggered)continue;
      e.phase+=dt;e.x+=e.vx*dt;if(Math.random()<.003)e.vx*=-1;
      e.y=floorY(e.x+20,e.y+e.h)-e.h;
      if(player.x<e.x+e.w&&player.x+42>e.x&&player.y<e.y+e.h&&player.y+58>e.y)hurt(e.x);
      if(hasPet&&Math.abs(e.x-player.x)<230){
        e.petCd=(e.petCd||0)-dt;
        if(e.petCd<=0){e.petCd=1;e.hp-=7;if(e.hp<=0){e.hp=0;e.triggered=true;setTimeout(()=>openQuiz(e),160)}}
      }
    }
    slashes.forEach(s=>{s.x+=s.vx*dt;s.life-=dt});slashes=slashes.filter(s=>s.life>0);
    particles.forEach(p=>{p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=430*dt;p.life-=dt});particles=particles.filter(p=>p.life>0);
    camera+=(player.x-width*.35-camera)*Math.min(1,dt*6);camera=Math.max(0,Math.min(worldWidth-width,camera));
    updateHud();
  }

  function roundedRect(x,y,w,h,r) {
    ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.fill();ctx.stroke();
  }
  function draw() {
    ctx.clearRect(0,0,width,height);
    const gradient=ctx.createLinearGradient(0,0,0,height);gradient.addColorStop(0,"#70d2ff");gradient.addColorStop(1,"#e8fbff");
    ctx.fillStyle=gradient;ctx.fillRect(0,0,width,height);
    if(!player)return;
    ctx.save();ctx.translate(-camera,0);
    ctx.fillStyle="#5fc86b";ctx.fillRect(0,ground(),worldWidth,18);
    ctx.fillStyle="#7b5838";ctx.fillRect(0,ground()+18,worldWidth,height-ground());
    for(const p of platforms){ctx.fillStyle="#5fc86b";ctx.strokeStyle="#23452c";roundedRect(p.x,p.y,p.w,p.h,8)}
    for(const e of enemies)if(e.alive){
      ctx.save();ctx.translate(e.x,e.y+Math.sin(e.phase*4)*2);
      ctx.fillStyle=e.boss?"#a54cff":"#64d979";ctx.strokeStyle="#20304b";ctx.lineWidth=3;roundedRect(0,0,e.w,e.h,15);
      ctx.fillStyle="#20304b";ctx.beginPath();ctx.arc(e.w*.32,e.h*.46,3,0,Math.PI*2);ctx.arc(e.w*.68,e.h*.46,3,0,Math.PI*2);ctx.fill();
      ctx.fillStyle="#20304b";ctx.fillRect(0,-8,e.w,5);ctx.fillStyle="#ff5d75";ctx.fillRect(0,-8,e.w*Math.max(0,e.hp/e.maxHp),5);ctx.restore();
    }
    ctx.save();ctx.translate(player.x+21,player.y);ctx.scale(player.dir,1);
    ctx.fillStyle="rgba(0,0,0,.22)";ctx.beginPath();ctx.ellipse(0,59,23,7,0,0,Math.PI*2);ctx.fill();
    ctx.fillStyle="#416dd8";ctx.strokeStyle="#20304b";ctx.lineWidth=3;roundedRect(-18,29,36,30,8);
    ctx.fillStyle="#ffd4b0";ctx.beginPath();ctx.arc(0,16,16,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.fillStyle="#3a2924";ctx.beginPath();ctx.arc(-2,10,16,Math.PI,0);ctx.fill();ctx.stroke();
    ctx.strokeStyle="#fff";ctx.lineWidth=6;ctx.beginPath();ctx.moveTo(11,39);ctx.lineTo(36,18);ctx.stroke();ctx.restore();
    if(pets.includes(currentGroup)){ctx.font="32px system-ui";ctx.fillText(petIcons[groups.indexOf(currentGroup)],player.x-30,player.y+45)}
    slashes.forEach(s=>{ctx.strokeStyle="#fff";ctx.lineWidth=7;ctx.beginPath();ctx.arc(s.x,s.y,32,-1.2,1.2);ctx.stroke()});
    ctx.restore();
  }
  function loop(time){const dt=Math.min(.033,(time-last)/1000||0);last=time;update(dt);draw();requestAnimationFrame(loop)}
  requestAnimationFrame(loop);

  document.querySelectorAll("[data-key]").forEach(button=>{
    const key=button.dataset.key;
    const down=e=>{e.preventDefault();keys[key]=true;button.classList.add("active")};
    const up=e=>{e.preventDefault();keys[key]=false;button.classList.remove("active")};
    button.addEventListener("pointerdown",down,{passive:false});
    button.addEventListener("pointerup",up,{passive:false});
    button.addEventListener("pointercancel",up,{passive:false});
    button.addEventListener("pointerleave",up,{passive:false});
  });

  const keyMap={ArrowLeft:"left",KeyA:"left",ArrowRight:"right",KeyD:"right",ArrowUp:"jump",KeyW:"jump",Space:"jump",KeyJ:"attack",KeyZ:"attack",KeyK:"skill",KeyX:"skill"};
  function visual(key,on){document.querySelector(`[data-key="${key}"]`)?.classList.toggle("active",on)}
  addEventListener("keydown",e=>{const k=keyMap[e.code];if(!k)return;e.preventDefault();keys[k]=true;visual(k,true)},{passive:false});
  addEventListener("keyup",e=>{const k=keyMap[e.code];if(!k)return;keys[k]=false;visual(k,false)});
  addEventListener("blur",()=>Object.keys(keys).forEach(k=>{keys[k]=false;visual(k,false)}));

  function returnLobby(){
    running=false;quizOpen=false;clearInterval(musicTimer);
    document.querySelectorAll(".overlay").forEach(x=>x.classList.remove("show"));
    document.getElementById("start").classList.add("show");
  }
  window.closeOverlay=id=>document.getElementById(id).classList.remove("show");
  document.getElementById("lobbyBtn").onclick=returnLobby;
  document.getElementById("endingLobby").onclick=returnLobby;
  document.querySelectorAll("[data-close]").forEach(b=>b.onclick=()=>window.closeOverlay(b.dataset.close));

  document.getElementById("bookBtn").onclick=()=>{
    document.getElementById("wrongList").innerHTML=wrongs.length
      ?wrongs.map((w,i)=>`<div class="item"><b>${i+1}. ${w.s}-${w.n}</b><div>${w.q}</div><div>你的答案：${w.chosen}</div><div>参考答案：${w.answer}</div></div>`).join("")
      :'<div class="item">暂时没有错题。</div>';
    document.getElementById("wrongBook").classList.add("show");
  };
  document.getElementById("rankBtn").onclick=()=>{
    const ranks=JSON.parse(localStorage.getItem("std4Ranks")||"[]");
    document.getElementById("rankList").innerHTML=ranks.length
      ?ranks.map((x,i)=>`<div class="item"><b>${i+1}. ${x.name}｜${x.group}组｜${x.rate}%</b><div>击败 ${x.kills}　金币 ${x.coins}　宠物 ${x.pets}</div></div>`).join("")
      :'<div class="item">暂时没有成绩。</div>';
    document.getElementById("ranking").classList.add("show");
  };
  document.getElementById("replay").onclick=()=>{document.getElementById("ending").classList.remove("show");buildGroup(currentGroup)};
  document.getElementById("musicBtn").onclick=e=>{musicOn=!musicOn;e.currentTarget.textContent="音乐："+(musicOn?"开":"关");if(musicOn){audio();startMusic()}else clearInterval(musicTimer)};

  const grid=document.getElementById("groupGrid");
  groups.forEach(group=>{
    const button=document.createElement("button");
    button.className="group-button";button.innerHTML=`${group}<small>${counts[group]}题</small>`;
    button.onclick=()=>{
      document.getElementById("name").textContent=document.getElementById("nameInput").value.trim()||"冒险者";
      document.getElementById("start").classList.remove("show");audio();buildGroup(group);
    };
    grid.appendChild(button);
  });
})();
