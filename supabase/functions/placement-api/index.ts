import {createClient} from "https://esm.sh/@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":Deno.env.get("APP_ORIGIN")||"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});
const levels=["A1","A2","B1","B2","C1"];
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 try{
  const token=req.headers.get("Authorization")?.replace("Bearer ","");
  if(!token)return json({error:"Sign in required"},401);
  const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const {data:{user},error:ue}=await db.auth.getUser(token);if(ue||!user)return json({error:"Invalid session"},401);
  const {data:profile}=await db.from("profiles").select("role,full_name").eq("id",user.id).single();
  const body=await req.json(),action=body.action;
  if(action==="start"){
   const {data:active}=await db.from("attempts").select("id").eq("student_id",user.id).eq("status","in_progress").maybeSingle();
   if(active)return json({error:"You already have an active test. Finish it before starting another."},409);
   const {data:attempt,error}=await db.from("attempts").insert({student_id:user.id}).select().single();if(error)throw error;
   // Seed the first question at A2. Each response moves the difficulty up/down; total capped at 50.
   const q=await nextQuestion(db,attempt.id,"A2",0,[]);
   return json({attempt_id:attempt.id,questions:[q]});
  }
  if(action==="answer"){
   const {data:a}=await db.from("attempts").select("*").eq("id",body.attempt_id).eq("student_id",user.id).single();
   if(!a||a.status!=="in_progress")return json({error:"Attempt not available"},404);
   if(Date.now()-new Date(a.started_at).getTime()>60*60*1000){await db.from("attempts").update({status:"expired",completed_at:new Date().toISOString()}).eq("id",a.id);return json({error:"Time limit reached"},410)}
   const {data:aq}=await db.from("attempt_questions").select("id,sequence,question_id").eq("attempt_id",a.id).eq("question_id",body.question_id).single();
   if(!aq)return json({error:"Question does not belong to this attempt"},400);
   const {error}=await db.from("attempt_questions").update({selected_index:body.selected_index,answered_at:new Date().toISOString()}).eq("id",aq.id);if(error)throw error;
   const {data:history}=await db.from("attempt_questions").select("question_id,selected_index,sequence").eq("attempt_id",a.id).order("sequence");
   const qids=(history||[]).map(x=>x.question_id);
   const {data:bank}=await db.schema("private").from("question_bank").select("id,level,correct_index").in("id",qids);
   const map=new Map((bank||[]).map(x=>[x.id,x]));
   const correct=(history||[]).filter(x=>map.get(x.question_id)?.correct_index===x.selected_index).length;
   const n=history?.length||1,rate=correct/n;
   let next=levels.indexOf(a.current_level);if(rate>=.75)next=Math.min(4,next+1);else if(rate<.4)next=Math.max(0,next-1);
   await db.from("attempts").update({current_level:levels[next],total_questions:n}).eq("id",a.id);
   const nextQ=n>=50?null:await nextQuestion(db,a.id,levels[next],n,qids);
   return json({next_question:nextQ,done:!nextQ});
  }
  if(action==="finish"){
   const {data:a}=await db.from("attempts").select("*").eq("id",body.attempt_id).eq("student_id",user.id).single();
   if(!a||a.status!=="in_progress")return json({error:"Attempt not available"},404);
   if(Date.now()-new Date(a.started_at).getTime()>60*60*1000){await db.from("attempts").update({status:"expired",completed_at:new Date().toISOString()}).eq("id",a.id);return json({error:"Time limit reached"},410)}
   const {data:rows}=await db.from("attempt_questions").select("question_id,selected_index,sequence").eq("attempt_id",a.id).order("sequence");
   const ids=(rows||[]).map(x=>x.question_id);
   const {data:bank,error}=await db.schema("private").from("question_bank").select("*").in("id",ids);if(error)throw error;
   const byId=new Map((bank||[]).map(q=>[q.id,q]));
   const review=(rows||[]).map(r=>{const q=byId.get(r.question_id)!;return {prompt:q.prompt,selected_text:r.selected_index===null?"Not answered":q.options[r.selected_index],correct_text:q.options[q.correct_index],correct:r.selected_index===q.correct_index,explanation:q.explanation}});
   const correct_count=review.filter(x=>x.correct).length,total_questions=review.length,score=total_questions?Math.round(correct_count/total_questions*100):0;
   // Provisional placement bands; calibrate with pilot cohorts before high-stakes use.
   const cefr_level=score<25?"A1":score<40?"A2":score<58?"B1":score<78?"B2":"C1";
   await db.from("attempts").update({status:"completed",completed_at:new Date().toISOString(),score,cefr_level,correct_count,total_questions}).eq("id",a.id);
   return json({score,cefr_level,correct_count,total_questions,review});
  }
  if(action==="owner_results"){
   if(profile?.role!=="owner")return json({error:"Owner access only"},403);
   const {data,error}=await db.from("attempts").select("id,student_id,score,cefr_level,correct_count,total_questions,completed_at").eq("status","completed").order("completed_at",{ascending:false});if(error)throw error;
   const ids=[...new Set((data||[]).map((x:any)=>x.student_id))];
   const {data:people}=ids.length?await db.from("profiles").select("id,full_name").in("id",ids):{data:[]};
   const names=new Map((people||[]).map((p:any)=>[p.id,p.full_name]));
   return json({results:(data||[]).map((x:any)=>({id:x.id,score:x.score,cefr_level:x.cefr_level,correct_count:x.correct_count,total_questions:x.total_questions,completed_at:x.completed_at,student_name:names.get(x.student_id)||"Student"}))});
  }
  return json({error:"Unknown action"},400);
 }catch(e){console.error(e);return json({error:"Server error. Please try again."},500)}
});
async function nextQuestion(db:any,attemptId:string,level:string,sequence:number,used:string[]){
 const excluded=used.length?`(${used.join(",")})`:"(00000000-0000-0000-0000-000000000000)";
 let {data:q}=await db.schema("private").from("question_bank").select("id,level,skill,prompt,options").eq("active",true).eq("level",level).not("id","in",excluded).limit(1).maybeSingle();
 // If the selected band has no unused items left, draw from the remaining bank so a learner can complete the full test.
 if(!q){const fallback=await db.schema("private").from("question_bank").select("id,level,skill,prompt,options").eq("active",true).not("id","in",excluded).limit(1).maybeSingle();q=fallback.data;}
 if(!q)return null;
 await db.from("attempt_questions").insert({attempt_id:attemptId,question_id:q.id,sequence:sequence+1});
 return {...q,sequence:sequence+1};
}