
import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";

const firebaseConfig = {
  apiKey: "AIzaSyDvfovjnpafdvoNrg6FNccyNHa43Q_3sp8",
  authDomain: "matchingapp-project-f684c.firebaseapp.com",
  projectId: "matchingapp-project-f684c",
  storageBucket: "matchingapp-project-f684c.firebasestorage.app",
  messagingSenderId: "692447365090",
  appId: "692447365090"
};

const app = initializeApp(firebaseConfig);
// データベース（db）を他のファイルでも使えるようにexportする
export const db = getFirestore(app);

export const auth = getAuth(app);

export const storage = getStorage(app);
