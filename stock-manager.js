import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendEmailVerification, reload, getIdToken, GoogleAuthProvider, signInWithPopup, signOut } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { getFirestore, collection, addDoc, getDocs, doc, updateDoc, deleteDoc, query, orderBy, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";
import { upload } from "https://esm.sh/@vercel/blob@2.0.0/client";
import { firebaseConfig, ADMIN_EMAIL } from "./firebase-config.js";

const app=initializeApp(firebaseConfig),auth=getAuth(app),db=getFirestore(app);
const $=s=>document.querySelector(s);let editingId=null,allProducts=[];
const status=(m,bad=false)=>{const el=$("#manager-panel").hidden?$("#login-status"):$("#manager-status");if(el){el.textContent=m;el.classList.toggle("error",bad)}};
const allowed=u=>u&&u.email===ADMIN_EMAIL;
function showPanel(user){$("#login-panel").hidden=!!user;$("#manager-panel").hidden=!user;if(user){$("#signed-email").textContent=user.email;loadProducts()}}
onAuthStateChanged(auth,user=>{if(user&&!allowed(user)){status("Signed in as "+(user.email||"unknown account")+". This is not the authorised account. Sign out and use "+ADMIN_EMAIL+".",true);signOut(auth);showPanel(null);return}showPanel(user||null);if(user&&!user.emailVerified)status("This account is signed in but Firebase still reports its email as NOT verified. After clicking the verification link in your inbox, press Refresh verification status below.");else if(user)status("Authorised and email verified. You can save products.");});
$("#refresh-verification").onclick=async()=>{const user=auth.currentUser;if(!user){status("Please sign in first.",true);return}try{await reload(user);await getIdToken(user,true);if(user.email!==ADMIN_EMAIL){status("Signed in as "+user.email+". This is not the authorised account "+ADMIN_EMAIL+".",true);return}if(user.emailVerified){status("Email verified successfully. You can now save products.");await loadProducts()}else{status("Firebase still shows this email as not verified. Open the latest verification email, click its link, then press Refresh verification status again.",true)}}catch(e){status("Could not refresh verification status: "+e.message,true)}};
$("#email-login").onclick=async()=>{try{await signInWithEmailAndPassword(auth,$("#email").value.trim(),$("#password").value)}catch(e){status(e.message,true)}};
$("#email-register").onclick=async()=>{try{const c=await createUserWithEmailAndPassword(auth,$("#email").value.trim(),$("#password").value);await sendEmailVerification(c.user);status("Verification email sent. Verify the authorised email, then sign in again.")}catch(e){status(e.message,true)}};
$("#google-login").onclick=async()=>{try{const p=new GoogleAuthProvider();p.setCustomParameters({prompt:"select_account"});await signInWithPopup(auth,p)}catch(e){status(e.message,true)}};
$("#logout").onclick=()=>signOut(auth);
async function loadProducts(){try{const snap=await getDocs(query(collection(db,"products"),orderBy("createdAt","desc")));allProducts=snap.docs.map(d=>({id:d.id,...d.data()}));render()}catch(e){status("Could not load products. Check that Firestore is created and its rules are published. "+e.message,true)}}
function render(){$("#inventory").innerHTML=allProducts.length?allProducts.map(p=>`<article class="item"><img src="${p.images?.[0]||''}" alt=""><div class="item-info"><small>${p.category||"Uncategorised"} • Stock: ${Number(p.stock||0)}</small><h3>${esc(p.name)}</h3><p>${new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",minimumFractionDigits:2,maximumFractionDigits:2}).format(Number(p.price||0))} • ${p.active===false?"Hidden":"Visible"}</p><div class="item-actions"><button data-edit="${p.id}">Edit</button><button data-toggle="${p.id}">${p.active===false?"Publish":"Hide"}</button><button data-delete="${p.id}" class="danger">Delete</button></div></div></article>`).join(""):'<p class="muted">No products yet. Add your first item above.</p>';
document.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>edit(b.dataset.edit));document.querySelectorAll("[data-toggle]").forEach(b=>b.onclick=()=>toggle(b.dataset.toggle));document.querySelectorAll("[data-delete]").forEach(b=>b.onclick=()=>remove(b.dataset.delete))}
function esc(s=""){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function edit(id){const p=allProducts.find(x=>x.id===id);if(!p)return;editingId=id;$("#name").value=p.name||"";$("#category").value=p.category||"Crystals";$("#price").value=p.price||"";$("#stock").value=p.stock||0;$("#description").value=p.description||"";$("#active").checked=p.active!==false;$("#form-title").textContent="Edit product";window.scrollTo({top:0,behavior:"smooth"})}
$("#clear-form").onclick=()=>{editingId=null;$("#product-form").reset();$("#form-title").textContent="Add a product"};
$("#product-form").onsubmit=async e=>{
  e.preventDefault();
  const user=auth.currentUser;
  if(!allowed(user)){status("Wrong account. Sign in with "+ADMIN_EMAIL+".",true);return}
  const btn=$("#save");btn.disabled=true;
  try{
    await reload(user);
    if(!user.emailVerified){status("This account is not yet verified in Firebase. Click the verification link in your inbox, then press Refresh verification status.",true);return}
    const files=[...$("#images").files];
    for(const file of files){
      if(!["image/jpeg","image/png","image/webp","image/gif"].includes(file.type))throw new Error("Please choose JPG, PNG, WEBP or GIF images only.");
      if(file.size>8*1024*1024)throw new Error("Each image must be smaller than 8 MB: "+file.name);
    }
    const idToken=await getIdToken(user,true);
    const imageUrls=[];
    for(let i=0;i<files.length;i++){
      const file=files[i],safe=file.name.replace(/[^a-zA-Z0-9._-]/g,"_");
      status("Uploading photo "+(i+1)+" of "+files.length+": "+file.name);
      const blob=await upload(`products/${user.uid}/${safe}`,file,{
        access:"public",
        handleUploadUrl:"/api/stock-upload",
        headers:{Authorization:"Bearer "+idToken},
        contentType:file.type,
        onUploadProgress:({percentage})=>status("Uploading "+file.name+": "+Math.round(percentage)+"%")
      });
      imageUrls.push(blob.url);
    }
    const existing=allProducts.find(p=>p.id===editingId);
    const data={name:$("#name").value.trim(),category:$("#category").value,price:Number($("#price").value),stock:Number($("#stock").value),description:$("#description").value.trim(),active:$("#active").checked,updatedAt:serverTimestamp(),...(imageUrls.length?{images:[...(existing?.images||[]),...imageUrls]}:{})};
    if(editingId)await updateDoc(doc(db,"products",editingId),data);
    else await addDoc(collection(db,"products"),{...data,images:imageUrls,createdAt:serverTimestamp()});
    $("#product-form").reset();editingId=null;$("#form-title").textContent="Add a product";status("Product saved successfully.");await loadProducts();
  }catch(err){status("Save failed: "+(err.message||"Please try again."),true)}
  finally{btn.disabled=false}
};
async function toggle(id){try{const p=allProducts.find(x=>x.id===id);await updateDoc(doc(db,"products",id),{active:p.active===false,updatedAt:serverTimestamp()});await loadProducts()}catch(e){status(e.message,true)}}
async function remove(id){if(!confirm("Delete this product? This cannot be undone."))return;try{await deleteDoc(doc(db,"products",id));await loadProducts();status("Product deleted.")}catch(e){status(e.message,true)}}
