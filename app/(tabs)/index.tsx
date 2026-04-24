import { createUserWithEmailAndPassword, onAuthStateChanged, signInWithEmailAndPassword, User } from "firebase/auth";
// firebase/firestore から setDoc と doc を追加
import { addDoc, collection, doc, getDocs, query, serverTimestamp, setDoc, where } from "firebase/firestore";
import React, { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { auth, db } from '../../firebaseConfig';

export default function HomeScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [user, setUser] = useState<User | null>(null);
  const [users, setUsers] = useState<any[]>([]); // 相手候補のリスト
  const [currentIndex, setCurrentIndex] = useState(0); // 表示中のユーザー番号

  // 1. ログイン状態の監視（ここを修正）
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      // ユーザーが切り替わる（またはログアウトする）タイミングで状態をリセット
      setCurrentIndex(0); // ページ番号を1人目に戻す
      setUsers([]);       // 名簿を一旦空にする
      
      setUser(currentUser);
      
      if (currentUser) {
        fetchUsers(); // ログインしている場合のみ名簿を取りに行く
      }
    });
    return unsubscribe;
  }, []);

  // 2. ユーザー一覧を取得する関数
  const fetchUsers = async () => {
    try {
      const querySnapshot = await getDocs(collection(db, "users"));
      // 自分以外のユーザーだけを表示対象にする
      const userList = querySnapshot.docs
        .map(doc => ({ id: doc.id, ...doc.data() }))
        .filter(u => u.id !== auth.currentUser?.uid); 
      setUsers(userList);
    } catch (error) {
      console.error("Fetch error:", error);
    }
  };

  // 3. 「いいね」または「パス」の処理
  const handleAction = async (isMatch: boolean) => {
    const targetUser = users[currentIndex];
    if (!user || !targetUser) return;

    if (isMatch) {
      try {
        // ① 自分の「いいね」を保存
        await addDoc(collection(db, "likes"), {
          fromUserId: user.uid,
          toUserId: targetUser.id,
          timestamp: serverTimestamp(),
        });

        // ② 相手が自分に「いいね」してくれているか確認
        const q = query(
          collection(db, "likes"),
          where("fromUserId", "==", targetUser.id), // 送り主が相手
          where("toUserId", "==", user.uid)        // 宛先が自分
        );

        const querySnapshot = await getDocs(q);

        // ③ もしデータが存在すればマッチング！
        if (!querySnapshot.empty) {
          Alert.alert(
            "💖 マッチング成立！",
            `${targetUser.name}さんと繋がりました！メッセージを送ってみましょう。`,
            [{ text: "最高！" }]
          );
          
          // (オプション) ここで "matches" コレクションに保存すると、
          // あとで「マッチ一覧画面」が作りやすくなります
        } else {
          Alert.alert("いいね！", `${targetUser.name}さんにいいねしました。`);
        }
      } catch (error) {
        console.error("Match check error:", error);
      }
    }

    // 次のユーザーへ
    if (currentIndex < users.length - 1) {
      setCurrentIndex(currentIndex + 1);
    } else {
      Alert.alert("終了", "新しいユーザーはいません。");
    }
  };

  const handleSignUp = async () => {
  try {
    // 1. Firebase Authentication でアカウントを作成
    const userCredential = await createUserWithEmailAndPassword(auth, email, password);
    const newUser = userCredential.user;

    // 2. 作成された UID を使って、Firestore の "users" コレクションにデータを保存
    await setDoc(doc(db, "users", newUser.uid), {
      name: email.split('@')[0], // とりあえずメールアドレスの@前を名前に設定
      role: "student",
      createdAt: serverTimestamp(),
    });

    Alert.alert("登録成功！", "ユーザー情報もデータベースに保存されました。");
  } catch (error: any) {
    console.error(error);
    Alert.alert("登録エラー", error.message);
  }
};

  const handleLogin = async () => {
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (error: any) { Alert.alert("ログインエラー", error.message); }
  };

  // --- 画面表示の分岐 ---

  // A. ログインしていない時
  if (!user) {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>Matching App</Text>
        <TextInput style={styles.input} placeholder="Email" value={email} onChangeText={setEmail} autoCapitalize="none" />
        <TextInput style={styles.input} placeholder="Password" value={password} onChangeText={setPassword} secureTextEntry />
        <TouchableOpacity style={styles.mainButton} onPress={handleLogin}><Text style={styles.buttonText}>ログイン</Text></TouchableOpacity>
        <TouchableOpacity style={styles.subButton} onPress={handleSignUp}><Text style={styles.buttonText}>新規登録</Text></TouchableOpacity>
      </View>
    );
  }

  // B. ユーザーデータ読み込み中
  if (users.length === 0) {
    return (
      <View style={styles.container}>
        <Text>ユーザーを探しています...</Text>
        <TouchableOpacity onPress={() => auth.signOut()}><Text style={{marginTop: 20, color: 'blue'}}>ログアウト</Text></TouchableOpacity>
      </View>
    );
  }

  // C. マッチング画面（カード表示）
  const currentUser = users[currentIndex];
  return (
    <View style={styles.container}>
      <Text style={styles.header}>ログイン中: {user.email}</Text>
      
      <View style={styles.card}>
        <Text style={styles.cardName}>{currentUser.name}</Text>
        <Text style={styles.cardRole}>{currentUser.role}</Text>
      </View>

      <View style={styles.actionContainer}>
        <TouchableOpacity style={[styles.circleButton, {backgroundColor: '#ccc'}]} onPress={() => handleAction(false)}>
          <Text style={styles.iconText}>✕</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.circleButton, {backgroundColor: '#ff4b67'}]} onPress={() => handleAction(true)}>
          <Text style={styles.iconText}>❤️</Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity onPress={() => auth.signOut()} style={styles.logoutLink}>
        <Text style={{color: '#888'}}>ログアウト</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f8f9fa', padding: 20 },
  title: { fontSize: 32, fontWeight: 'bold', color: '#ff4b67', marginBottom: 40 },
  header: { position: 'absolute', top: 60, fontSize: 12, color: '#aaa' },
  input: { width: '100%', height: 50, backgroundColor: '#fff', borderRadius: 10, paddingHorizontal: 15, marginBottom: 15, borderWeight: 1, borderColor: '#ddd' },
  mainButton: { width: '100%', height: 50, backgroundColor: '#ff4b67', borderRadius: 10, justifyContent: 'center', alignItems: 'center', marginBottom: 10 },
  subButton: { width: '100%', height: 50, backgroundColor: '#6c757d', borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: 'bold' },
  card: { width: '90%', height: 400, backgroundColor: '#fff', borderRadius: 20, justifyContent: 'center', alignItems: 'center', elevation: 5, shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 10 },
  cardName: { fontSize: 30, fontWeight: 'bold' },
  cardRole: { fontSize: 18, color: '#777', marginTop: 10 },
  actionContainer: { flexDirection: 'row', marginTop: 40, gap: 30 },
  circleButton: { width: 70, height: 70, borderRadius: 35, justifyContent: 'center', alignItems: 'center', elevation: 3 },
  iconText: { fontSize: 30, color: '#fff', fontWeight: 'bold' },
  logoutLink: { marginTop: 40 }
});