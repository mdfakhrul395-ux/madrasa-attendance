/* ShikkhaOS — tracker-guard.js
 * index.html-এ usage-tracker.js এর ঠিক আগে লোড করুন (firebase-config.js এর পরে):
 *   <script defer src="tracker-guard.js"></script>
 *   <script defer src="usage-tracker.js"></script>
 *
 * কাজ: Firestore-এর আসল (অপরিবর্তিত) DocumentReference.set মেথডটি আগেভাগে তুলে রাখা, যাতে reads-diet.js
 * ব্যবহার-গণনার নিজের লেখাকে (usage_stats) গণনার বাইরে রাখতে পারে। আর কিছু করে না।
 */
(function () {
  try {
    if (window.firebase && firebase.firestore && !window.__rawDocSet) {
      window.__rawDocSet = firebase.firestore.DocumentReference.prototype.set;
    }
  } catch (e) { /* ignore */ }
})();
