self.addEventListener("push",event=>{
 event.waitUntil(self.registration.showNotification("Tata na Baczności",{
   body:"Masz nowe powiadomienie w Moje TnB.",icon:"/favicon.png",tag:"tnb-notices"
 }));
});
self.addEventListener("notificationclick",event=>{
 event.notification.close();
 event.waitUntil(self.clients.openWindow("/moje-tnb#powiadomienia"));
});
