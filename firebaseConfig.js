import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";

// Firebase Console → Storage 画面に表示されるバケット名と一致させること
// （Storage を「始める」前はどちらの URL も 404 になる）
const STORAGE_BUCKET = "matchingapp-project-f684c.appspot.com";

const firebaseConfig = {
  apiKey: "AIzaSyDvfovjnpafdvoNrg6FNccyNHa43Q_3sp8",
  authDomain: "matchingapp-project-f684c.firebaseapp.com",
  projectId: "matchingapp-project-f684c",
  storageBucket: STORAGE_BUCKET,
  messagingSenderId: "692447365090",
  appId: "692447365090",
};

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app);
export const auth = getAuth(app);
export const storage = getStorage(app, `gs://${STORAGE_BUCKET}`);
