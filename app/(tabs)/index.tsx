import * as ImagePicker from 'expo-image-picker';
import { createUserWithEmailAndPassword, onAuthStateChanged, signInWithEmailAndPassword, User } from "firebase/auth";
import { addDoc, collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, where } from "firebase/firestore";
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Dimensions, Image, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring
} from 'react-native-reanimated';
import { auth, db, storage } from '../../firebaseConfig';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const SWIPE_THRESHOLD = SCREEN_WIDTH * 0.25;
const DEFAULT_IMAGE = "https://cdn.pixabay.com/photo/2015/10/05/22/37/blank-profile-picture-973460_1280.png";

export default function HomeScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [isOnboarding, setIsOnboarding] = useState(false);
  const [regName, setRegName] = useState('');
  const [regRole, setRegRole] = useState('');
  const [regPhoto, setRegPhoto] = useState(DEFAULT_IMAGE);
  const [uploading, setUploading] = useState(false);
  const [users, setUsers] = useState<any[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);

  // Animation values
  const translateX = useSharedValue(0);

  // 1. ログイン状態の監視（ここを修正）
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      // ★【ここを追加】ユーザーが切り替わるタイミングでStateを新品に戻す
      setCurrentIndex(0); 
      setUsers([]);       
      
      setUser(currentUser);
      if (currentUser) {
        // ユーザー情報の完全性をチェック（お友達のコードをそのまま維持）
        const userDoc = await getDoc(doc(db, "users", currentUser.uid));
        if (!userDoc.exists() || !userDoc.data().name) {
          setIsOnboarding(true);
        } else {
          setIsOnboarding(false);
          fetchUsers();
        }
      }
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  const fetchUsers = async () => {
    if (!auth.currentUser) return;
    try {
      // ① 自分がすでにスワイプ（いいね or バツ）した履歴をすべて取得
      const swipeQuery = query(
        collection(db, "swipes"),
        where("fromUserId", "==", auth.currentUser.uid)
      );
      const swipeSnapshot = await getDocs(swipeQuery);
      
      // すでに判定済みの相手のIDの配列（リスト）を作る
      const judgedUserIds = swipeSnapshot.docs.map(doc => doc.data().toUserId);

      // ② 全ユーザーを取得
      const querySnapshot = await getDocs(collection(db, "users"));
      
      // ③ 「自分自身」と「すでに判定済みの人」を両方除外する
      const userList = querySnapshot.docs
        .map(doc => ({ id: doc.id, ...doc.data() }))
        .filter(u => u.id !== auth.currentUser?.uid && !judgedUserIds.includes(u.id)); 
        
      setUsers(userList);
    } catch (error) {
      console.error("Fetch error:", error);
    }
  };

  const nextCard = useCallback(() => {
    translateX.value = 0;
    if (currentIndex < users.length - 1) {
      setCurrentIndex(prev => prev + 1);
    } else {
      Alert.alert("終了", "新しいユーザーはいません。");
      setCurrentIndex(prev => prev + 1);
    }
  }, [currentIndex, users.length]);

  const handleSwipeComplete = (direction: 'left' | 'right') => {
    const isMatch = direction === 'right';
    handleAction(isMatch);
    nextCard();
  };

  const gesture = Gesture.Pan()
    .onUpdate((event) => {
      translateX.value = event.translationX;
    })
    .onEnd((event) => {
      if (Math.abs(event.translationX) > SWIPE_THRESHOLD) {
        const direction = event.translationX > 0 ? 'right' : 'left';
        translateX.value = withSpring(direction === 'right' ? SCREEN_WIDTH : -SCREEN_WIDTH, {}, () => {
          runOnJS(handleSwipeComplete)(direction);
        });
      } else {
        translateX.value = withSpring(0);
      }
    });

  const animatedStyle = useAnimatedStyle(() => {
    const rotate = interpolate(
      translateX.value,
      [-SCREEN_WIDTH / 2, 0, SCREEN_WIDTH / 2],
      [-10, 0, 10],
      Extrapolation.CLAMP
    );
    return { transform: [{ translateX: translateX.value }, { rotate: `${rotate}deg` }] };
  });

  const likeOpacity = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [0, SWIPE_THRESHOLD], [0, 1], Extrapolation.CLAMP),
  }));

  const nopeOpacity = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [-SWIPE_THRESHOLD, 0], [1, 0], Extrapolation.CLAMP),
  }));

  const handleAction = async (isMatch: boolean) => {
    const targetUser = users[currentIndex];
    if (!user || !targetUser) return;

    try {
      // ① 「いいね」でも「バツ」でも、スワイプ履歴としてFirestoreに保存する
      await addDoc(collection(db, "swipes"), {
        fromUserId: user.uid,
        toUserId: targetUser.id,
        type: isMatch ? "like" : "nope", // 右スワイプならlike、左ならnope
        timestamp: serverTimestamp(),
      });

      // ② 「いいね」の場合のみ、相手も自分をいいねしているか（マッチング）をチェック
      if (isMatch) {
        const q = query(
          collection(db, "swipes"),
          where("fromUserId", "==", targetUser.id), // 送り主が相手
          where("toUserId", "==", user.uid),        // 宛先が自分
          where("type", "==", "like")               // 相手も「いいね」していること
        );
        const querySnapshot = await getDocs(q);

        if (!querySnapshot.empty) {
          Alert.alert("💖 マッチング成立！", `${targetUser.name}さんと繋がりました！`);
          
          // ★【ここを追加】matchesコレクションに、2人のUIDを配列で保存する
          await addDoc(collection(db, "matches"), {
            members: [user.uid, targetUser.id], // 2人のUIDを入れる
            timestamp: serverTimestamp(),
          });
        }
      }
    } catch (error) { 
      console.error("Swipe action error:", error); 
    }
  };

  const handleSignUp = async () => {
    try {
      await createUserWithEmailAndPassword(auth, email, password);
      // onAuthStateChanged が発火し、isOnboarding = true になる
    } catch (error: any) { Alert.alert("登録エラー", error.message); }
  };

  const handleLogin = async () => {
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (error: any) { Alert.alert("ログインエラー", error.message); }
  };

  const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.5 });
    if (!result.canceled && result.assets[0].uri) {
      setRegPhoto(result.assets[0].uri);
    }
  };

  const handleCompleteRegistration = async () => {
    if (!user || !regName || !regRole) {
      Alert.alert("エラー", "名前と役割を入力してください。");
      return;
    }
    setUploading(true);
    try {
      let photoURL = DEFAULT_IMAGE;
      if (regPhoto !== DEFAULT_IMAGE) {
        const response = await fetch(regPhoto);
        const blob = await response.blob();
        const storageRef = ref(storage, `profiles/${user.uid}`);
        await uploadBytes(storageRef, blob);
        photoURL = await getDownloadURL(storageRef);
      }

      await setDoc(doc(db, "users", user.uid), {
        name: regName,
        role: regRole,
        photoURL: photoURL,
        createdAt: serverTimestamp(),
      });
      setIsOnboarding(false);
      fetchUsers();
    } catch (error: any) {
      Alert.alert("エラー", error.message);
    } finally {
      setUploading(false);
    }
  };

  if (loading) return <View style={styles.container}><ActivityIndicator size="large" color="#ff4b67" /></View>;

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

  if (isOnboarding) {
    return (
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.title}>プロフィール設定</Text>
        <View style={styles.onboardingCard}>
          <TouchableOpacity onPress={pickImage} style={styles.photoPicker}>
            <Image source={{ uri: regPhoto }} style={styles.regPhoto} />
            <Text style={{color: '#ff4b67', marginTop: 10}}>写真を設定</Text>
          </TouchableOpacity>
          <TextInput style={styles.input} placeholder="お名前" value={regName} onChangeText={setRegName} />
          <TextInput style={styles.input} placeholder="役割 (例: 大学生, エンジニア)" value={regRole} onChangeText={setRegRole} />
          <TouchableOpacity 
            style={[styles.mainButton, uploading && {backgroundColor: '#ffb3bc'}]} 
            onPress={handleCompleteRegistration}
            disabled={uploading}
          >
            <Text style={styles.buttonText}>{uploading ? "保存中..." : "はじめる"}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    );
  }

  if (currentIndex >= users.length) {
    return (
      <View style={styles.container}>
        <Text>新しいユーザーはいません。</Text>
        <TouchableOpacity onPress={() => auth.signOut()}><Text style={{marginTop: 20, color: 'blue'}}>ログアウト</Text></TouchableOpacity>
      </View>
    );
  }

  const currentUser = users[currentIndex];
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <View style={styles.container}>
        <Text style={styles.header}>ログイン中: {user.email}</Text>
        <View style={styles.cardContainer}>
          <GestureDetector gesture={gesture}>
            <Animated.View style={[styles.card, animatedStyle]}>
              <Image source={{ uri: currentUser.photoURL || DEFAULT_IMAGE }} style={styles.cardImage} />
              <View style={styles.cardInfo}>
                <Text style={styles.cardName}>{currentUser.name}</Text>
                <Text style={styles.cardRole}>{currentUser.role}</Text>
              </View>
              <Animated.View style={[styles.likeLabel, likeOpacity]}><Text style={styles.likeText}>LIKE</Text></Animated.View>
              <Animated.View style={[styles.nopeLabel, nopeOpacity]}><Text style={styles.nopeText}>NOPE</Text></Animated.View>
            </Animated.View>
          </GestureDetector>
        </View>
        <View style={styles.actionContainer}>
          <TouchableOpacity style={[styles.circleButton, {backgroundColor: '#ccc'}]} onPress={() => { translateX.value = withSpring(-SCREEN_WIDTH, {}, () => { runOnJS(handleSwipeComplete)('left'); }); }}>
            <Text style={styles.iconText}>✕</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.circleButton, {backgroundColor: '#ff4b67'}]} onPress={() => { translateX.value = withSpring(SCREEN_WIDTH, {}, () => { runOnJS(handleSwipeComplete)('right'); }); }}>
            <Text style={styles.iconText}>❤️</Text>
          </TouchableOpacity>
        </View>
        <TouchableOpacity onPress={() => auth.signOut()} style={styles.logoutLink}><Text style={{color: '#888'}}>ログアウト</Text></TouchableOpacity>
      </View>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f8f9fa', padding: 20 },
  title: { fontSize: 32, fontWeight: 'bold', color: '#ff4b67', marginBottom: 40 },
  header: { position: 'absolute', top: 60, fontSize: 12, color: '#aaa' },
  input: { width: '100%', height: 50, backgroundColor: '#fff', borderRadius: 10, paddingHorizontal: 15, marginBottom: 15, borderColor: '#ddd', borderWidth: 1 },
  mainButton: { width: '100%', height: 50, backgroundColor: '#ff4b67', borderRadius: 10, justifyContent: 'center', alignItems: 'center', marginBottom: 10 },
  subButton: { width: '100%', height: 50, backgroundColor: '#6c757d', borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: 'bold' },
  onboardingCard: { width: '100%', backgroundColor: '#fff', padding: 20, borderRadius: 20, elevation: 5, shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 10, alignItems: 'center' },
  photoPicker: { alignItems: 'center', marginBottom: 20 },
  regPhoto: { width: 120, height: 120, borderRadius: 60, backgroundColor: '#eee' },
  cardContainer: { width: '100%', height: 450, alignItems: 'center' },
  card: { width: '90%', height: 450, backgroundColor: '#fff', borderRadius: 20, overflow: 'hidden', elevation: 5, shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 10, position: 'absolute' },
  cardImage: { width: '100%', height: 320, backgroundColor: '#eee' },
  cardInfo: { padding: 15, alignItems: 'center' },
  cardName: { fontSize: 30, fontWeight: 'bold' },
  cardRole: { fontSize: 18, color: '#777', marginTop: 5 },
  actionContainer: { flexDirection: 'row', marginTop: 20, gap: 30 },
  circleButton: { width: 70, height: 70, borderRadius: 35, justifyContent: 'center', alignItems: 'center', elevation: 3 },
  iconText: { fontSize: 30, color: '#fff', fontWeight: 'bold' },
  logoutLink: { marginTop: 40 },
  likeLabel: { position: 'absolute', top: 40, left: 40, borderWidth: 4, borderColor: '#4caf50', padding: 5, borderRadius: 10, transform: [{ rotate: '-20deg' }] },
  likeText: { color: '#4caf50', fontSize: 32, fontWeight: 'bold' },
  nopeLabel: { position: 'absolute', top: 40, right: 40, borderWidth: 4, borderColor: '#f44336', padding: 5, borderRadius: 10, transform: [{ rotate: '20deg' }] },
  nopeText: { color: '#f44336', fontSize: 32, fontWeight: 'bold' },
});
