import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import assert from "node:assert/strict";
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
const url = "http://127.0.0.1:54321";
const base = "http://127.0.0.1:4173";
const client = key => createClient(url, key, {auth:{persistSession:false,autoRefreshToken:false}});
const db = client(process.env.LOCAL_ROLE_KEY);
const check = ({data,error}) => { if (error) throw error; return data; };
const make = async nick => {
  const email = randomUUID()+"@example.com", password = randomUUID()+"Aa9!";
  const {user} = check(await db.auth.admin.createUser({ email,password,email_confirm:true,
    user_metadata:{nick,first_name:"Test",last_name:"TNB"} }));
  return {id:user.id,email,password};
};
const member = await make("MemberQA"), admin = await make("AdminQA");
check(await db.from("user_roles").insert({user_id:admin.id,role:"admin"}));
check(await db.from("platform_settings").update({maintenance_enabled:false}).eq("id",1));
const browser = await chromium.launch();
const errors = [];
async function login(account, isAdmin) {
  const page = await browser.newPage({viewport:{width:isAdmin?1365:390,height:900}});
  page.on("pageerror", e=>errors.push(e.name));
  await page.route("**/*",route=>["127.0.0.1","localhost"].includes(new URL(route.request().url()).hostname)?route.continue():route.abort());
  await page.goto(base+"/auth"+(isAdmin?"?admin=1":""));
  await page.locator("#email").fill(account.email);
  await page.locator("#password").fill(account.password);
  await page.getByRole("button",{name:"Zaloguj",exact:true}).click();
  await page.waitForURL(u=>isAdmin?u.pathname.startsWith("/admin"):u.pathname==="/moje-tnb");
  return page;
}
try {
  const user = await login(member,false);
  const moderator = await login(admin,true);
  await moderator.goto(base+"/admin/spolecznosc");
  await moderator.getByRole("heading",{name:"Moderacja społeczności"}).waitFor();
  await user.goto(base+"/admin");
  await user.getByRole("heading",{name:"Brak dostępu"}).waitFor();
  await user.goto(base+"/spolecznosc");
  await user.getByText(/Publikowanie wpisów i komentarzy wymaga zgody/).waitFor();
  assert.equal(await user.locator("#new-post").count(),0);
  const manager = client(process.env.VITE_SUPABASE_PUBLISHABLE_KEY);
  check(await manager.auth.signInWithPassword({email:admin.email,password:admin.password}));
  const approve = async allow => check(await manager.rpc("set_article_comment_approval",{target_id:member.id,allow_comments:allow}));
  await approve(true);
  await user.getByText("Sprawdź ponownie",{exact:true}).first().click();
  await user.locator("#new-post").fill("Test rozmowy QA");
  await user.getByRole("button",{name:"Opublikuj",exact:true}).click();
  await user.locator("article").getByText("Test rozmowy QA",{exact:true}).first().waitFor();
  const post=check(await db.from("community_posts").select("id").eq("author_id",member.id).single());
  await user.goto(base+"/spolecznosc/"+post.id);
  await user.locator("#new-comment").fill("Odpowiedź QA");
  await user.getByRole("button",{name:"Dodaj komentarz",exact:true}).click();
  await user.locator("p").filter({hasText:"Odpowiedź QA"}).waitFor();
  await approve(false);
  await user.reload();
  await user.getByText(/Publikowanie wpisów i komentarzy wymaga zgody/).waitFor();
  assert.equal(await user.locator("#new-comment").count(),0);
  assert.deepEqual(errors,[]);
  console.log("PASS: user, admin, denial, approval, post, comment, revocation");
} finally { await browser.close(); }
