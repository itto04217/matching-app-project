import * as Device from 'expo-device';
import * as ImagePicker from 'expo-image-picker';
import * as Notifications from 'expo-notifications';
import { createUserWithEmailAndPassword, onAuthStateChanged, signInWithEmailAndPassword, sendPasswordResetEmail, User } from "firebase/auth";
import { addDoc, collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where } from "firebase/firestore";
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Dimensions, Image, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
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

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const SWIPE_THRESHOLD = SCREEN_WIDTH * 0.25;
const DEFAULT_IMAGE = "https://cdn.pixabay.com/photo/2015/10/05/22/37/blank-profile-picture-973460_1280.png";

// 通知の受信設定
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true, // 互換性のために残す場合もありますが、以下を追加
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export default function HomeScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [isOnboarding, setIsOnboarding] = useState(false);
  
  // マッチングモーダル用のState
  const [showMatchModal, setShowMatchModal] = useState(false);
  const [matchedPartner, setMatchedPartner] = useState<any>(null);
  const [currentUserData, setCurrentUserData] = useState<any>(null);

  // 初期登録用のState（拡張）
  const [regName, setRegName] = useState('');
  const [regRole, setRegRole] = useState('');
  const [regPhoto, setRegPhoto] = useState(DEFAULT_IMAGE);
  const [regAge, setRegAge] = useState('');
  const [regHobby, setRegHobby] = useState('');
  const [regFavoritePlace, setRegFavoritePlace] = useState('');
  const [regMessage, setRegMessage] = useState('');
  
  const [uploading, setUploading] = useState(false);
  const [users, setUsers] = useState<any[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);

  // Animation values
  const translateX = useSharedValue(0);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setCurrentIndex(0);
      setUsers([]);
      setUser(currentUser);
      if (currentUser) {
        const userDoc = await getDoc(doc(db, "users", currentUser.uid));
        if (!userDoc.exists() || !userDoc.data().name) {
          setIsOnboarding(true);
        } else {
          setIsOnboarding(false);
          setCurrentUserData(userDoc.data());
          fetchUsers();
          registerForPushNotificationsAsync(currentUser.uid);
        }
      }
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  // プッシュ通知トークンの登録
  const registerForPushNotificationsAsync = async (uid: string) => {
    if (Platform.OS === 'web' || !Device.isDevice) {
      console.log("プッシュ通知スキップ: Webまたはシミュレーターです");
      return;
    }
    
    try {
      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;
      if (existingStatus !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }
      if (finalStatus !== 'granted') {
        console.log("通知許可が得られませんでした");
        return;
      }

      // トークンを取得
      const tokenResponse = await Notifications.getExpoPushTokenAsync();
      const token = tokenResponse.data;
      console.log("取得したプッシュトークン:", token);

      // Firestoreを更新
      await updateDoc(doc(db, "users", uid), { pushToken: token });
      console.log("Firestoreにトークンを保存しました");
    } catch (error) {
      console.error("プッシュトークン取得エラー:", error);
    }
  };

  const fetchUsers = async () => {
    if (!auth.currentUser) return;
    try {
      // 1. 自分が既にスワイプした相手のIDを取得
      const swipeQuery = query(collection(db, "swipes"), where("fromUserId", "==", auth.currentUser.uid));
      const swipeSnapshot = await getDocs(swipeQuery);
      const judgedUserIds = swipeSnapshot.docs.map(doc => doc.data().toUserId);

      // 2. ユーザー一覧を取得してフィルタリング
      const querySnapshot = await getDocs(collection(db, "users"));
      const userList = querySnapshot.docs
        .map(doc => ({ id: doc.id, ...(doc.data() as { name?: string; [key: string]: any }) }))
        .filter(u => {
          const isMe = u.id === auth.currentUser?.uid;
          const alreadySwiped = judgedUserIds.includes(u.id);
          const hasName = !!u.name; // プロフィール未設定ユーザーを除外
          return !isMe && !alreadySwiped && hasName;
        }); 
      
      setUsers(userList);
      setCurrentIndex(0); // インデックスをリセット
    } catch (error) {
      console.error("Fetch error:", error);
    }
  };

  const nextCard = useCallback(() => {
    translateX.value = 0;
    setCurrentIndex(prev => prev + 1);
  }, []);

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
    const rotate = interpolate(translateX.value, [-SCREEN_WIDTH / 2, 0, SCREEN_WIDTH / 2], [-10, 0, 10], Extrapolation.CLAMP);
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
    
    console.log(`スワイプ操作: ${user.uid} -> ${targetUser.id} (${isMatch ? 'LIKE' : 'NOPE'})`);
    
    try {
      await addDoc(collection(db, "swipes"), {
        fromUserId: user.uid,
        toUserId: targetUser.id,
        type: isMatch ? "like" : "nope",
        timestamp: serverTimestamp(),
      });

      if (isMatch) {
        console.log("相互LIKEを確認中...");
        const q = query(
          collection(db, "swipes"), 
          where("fromUserId", "==", targetUser.id), 
          where("toUserId", "==", user.uid), 
          where("type", "==", "like")
        );
        
        const querySnapshot = await getDocs(q);
        console.log("相互LIKEの結果件数:", querySnapshot.size);

        if (!querySnapshot.empty) {
          console.log("💖 マッチング成立！モーダルを表示します。");
          setMatchedPartner(targetUser);
          setShowMatchModal(true);
          
          await addDoc(collection(db, "matches"), {
            members: [user.uid, targetUser.id],
            timestamp: serverTimestamp(),
          });

          if (targetUser.pushToken) {
            console.log("相手にプッシュ通知を送信中...", targetUser.pushToken);
            sendPushNotification(targetUser.pushToken, currentUserData?.name || '誰か');
          } else {
            console.log("相手のプッシュトークンがないため、ローカル通知でシミュレートします。");
            sendPushNotification(null, currentUserData?.name || '誰か');
          }
        } else {
          console.log("相手はまだあなたをLIKEしていません。");
        }
      }
    } catch (error) { 
      console.error("Match process error:", error);
      Alert.alert("エラー", "マッチング処理中に問題が発生しました。コンソールを確認してください。");
    }
  };

  // 簡易的な通知送信関数
  const sendPushNotification = async (expoPushToken: string | null, myName: string, bodyText?: string) => {
    const title = '💖 新しいマッチング！';
    const body = bodyText || `${myName}さんとマッチしました！メッセージを送りましょう。`;

    if (!expoPushToken || Platform.OS === 'web' || !Device.isDevice) {
      if (Platform.OS === 'web') {
        alert(`🔔 通知: ${title}\n${body}`);
        return;
      }
      console.log("シミュレータ環境/トークン無効のため、ローカル通知を送信します。");
      await Notifications.scheduleNotificationAsync({
        content: {
          title,
          body,
          sound: 'default',
          data: { screen: 'matches' },
        },
        trigger: null,
      });
      return;
    }

    const message = {
      to: expoPushToken,
      sound: 'default',
      title,
      body,
      data: { screen: 'matches' },
    };

    await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(message),
    });
  };

  const handleSignUp = async () => {
    try {
      await createUserWithEmailAndPassword(auth, email, password);
    } catch (error: any) { Alert.alert("登録エラー", error.message); }
  };

  const handleLogin = async () => {
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (error: any) { Alert.alert("ログインエラー", error.message); }
  };

  const handlePasswordReset = async () => {
    const emailStr = email.trim();
    if (!emailStr) {
      Alert.alert("メールアドレスを入力してください", "パスワード再設定用のメールを送信するには、Email入力欄にメールアドレスを入力してください。");
      return;
    }

    try {
      await sendPasswordResetEmail(auth, emailStr);
      Alert.alert("メールを送信しました", `${emailStr} 宛てにパスワード再設定用リンクを記載したメールを送信しました。受信トレイをご確認ください。`);
    } catch (error: any) {
      console.error("Password reset error:", error);
      Alert.alert("エラー", error.message);
    }
  };

  const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.5 });
    if (!result.canceled && result.assets[0].uri) {
      setRegPhoto(result.assets[0].uri);
    }
  };

  const handleCompleteRegistration = async () => {
    if (!user || !regName || !regAge) {
      Alert.alert("エラー", "名前と年齢は必須です。");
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

      const userData = {
        name: regName,
        role: regRole,
        age: regAge,
        hobby: regHobby,
        favoritePlace: regFavoritePlace,
        message: regMessage,
        photoURL: photoURL,
        createdAt: serverTimestamp(),
      };
      await setDoc(doc(db, "users", user.uid), userData);
      setCurrentUserData(userData);
      setIsOnboarding(false);
      fetchUsers();
      registerForPushNotificationsAsync(user.uid);
    } catch (error: any) { Alert.alert("エラー", error.message); }
    finally { setUploading(false); }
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
        <TouchableOpacity style={styles.resetButton} onPress={handlePasswordReset}>
          <Text style={styles.resetButtonText}>パスワードを忘れた方はこちら</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (isOnboarding) {
    return (
      <ScrollView contentContainerStyle={styles.scrollContainer}>
        <Text style={styles.title}>プロフィール設定</Text>
        <View style={styles.onboardingCard}>
          <TouchableOpacity onPress={pickImage} style={styles.photoPicker}>
            <Image source={{ uri: regPhoto }} style={styles.regPhoto} />
            <Text style={{color: '#ff4b67', marginTop: 10}}>写真を設定</Text>
          </TouchableOpacity>
          <TextInput style={styles.input} placeholder="お名前" value={regName} onChangeText={setRegName} />
          <TextInput style={styles.input} placeholder="年齢" value={regAge} onChangeText={setRegAge} keyboardType="numeric" />
          <TextInput style={styles.input} placeholder="役割 (例: 大学生, エンジニア)" value={regRole} onChangeText={setRegRole} />
          <TextInput style={styles.input} placeholder="趣味" value={regHobby} onChangeText={setRegHobby} />
          <TextInput style={styles.input} placeholder="好きな場所" value={regFavoritePlace} onChangeText={setRegFavoritePlace} />
          <TextInput style={[styles.input, {height: 80}]} placeholder="一言メッセージ" value={regMessage} onChangeText={setRegMessage} multiline />
          
          <TouchableOpacity style={[styles.mainButton, uploading && {backgroundColor: '#ffb3bc'}]} onPress={handleCompleteRegistration} disabled={uploading}>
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
              
              <ScrollView style={styles.cardInfoScroll} showsVerticalScrollIndicator={false}>
                <Text style={styles.cardName}>{currentUser.name} <Text style={styles.cardAge}>{currentUser.age ? `${currentUser.age}歳` : ''}</Text></Text>
                <Text style={styles.cardRole}>📍 {currentUser.role || '未設定'}</Text>
                
                {currentUser.hobby && <Text style={styles.cardSubText}>🎨 趣味: {currentUser.hobby}</Text>}
                {currentUser.favoritePlace && <Text style={styles.cardSubText}>🏝️ 好きな場所: {currentUser.favoritePlace}</Text>}
                {currentUser.message && (
                  <View style={styles.messageBubble}>
                    <Text style={styles.messageText}>{currentUser.message}</Text>
                  </View>
                )}
              </ScrollView>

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
        <TouchableOpacity 
          onPress={async () => {
            let token = null;
            try {
              if (Device.isDevice) {
                token = (await Notifications.getExpoPushTokenAsync()).data;
              }
            } catch (err) {
              console.log("テスト送信用のトークン取得をスキップまたは失敗:", err);
            }
            sendPushNotification(token, "テスト送信", "これはテスト通知です！");
          }} 
          style={{marginTop: 20, backgroundColor: '#eee', padding: 10, borderRadius: 10}}>
          <Text>🔔 自分にテスト通知を送る</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => auth.signOut()} style={styles.logoutLink}><Text style={{color: '#888'}}>ログアウト</Text></TouchableOpacity>

        {/* マッチング成立時の全画面モーダル */}
        <Modal visible={showMatchModal} transparent animationType="fade">
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <Text style={styles.matchTitle}>IT'S A MATCH!</Text>
              <Text style={styles.matchSubTitle}>{matchedPartner?.name}さんとマッチしました</Text>
              
              <View style={styles.matchImagesContainer}>
                <Image source={{ uri: currentUserData?.photoURL || DEFAULT_IMAGE }} style={styles.matchAvatar} />
                <Image source={{ uri: matchedPartner?.photoURL || DEFAULT_IMAGE }} style={styles.matchAvatar} />
              </View>

              <TouchableOpacity 
                style={styles.modalMainButton} 
                onPress={() => setShowMatchModal(false)}>
                <Text style={styles.modalButtonText}>メッセージを送る</Text>
              </TouchableOpacity>
              
              <TouchableOpacity 
                style={styles.modalSubButton} 
                onPress={() => setShowMatchModal(false)}>
                <Text style={styles.modalButtonTextSecondary}>スワイプを続ける</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      </View>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f8f9fa', padding: 20 },
  scrollContainer: { flexGrow: 1, backgroundColor: '#f8f9fa', padding: 20, paddingTop: 60, alignItems: 'center' },
  title: { fontSize: 32, fontWeight: 'bold', color: '#ff4b67', marginBottom: 40 },
  header: { position: 'absolute', top: 60, fontSize: 12, color: '#aaa' },
  input: { width: '100%', height: 50, backgroundColor: '#fff', borderRadius: 10, paddingHorizontal: 15, marginBottom: 15, borderColor: '#ddd', borderWidth: 1 },
  mainButton: { width: '100%', height: 50, backgroundColor: '#ff4b67', borderRadius: 10, justifyContent: 'center', alignItems: 'center', marginBottom: 10, marginTop: 10 },
  subButton: { width: '100%', height: 50, backgroundColor: '#6c757d', borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: 'bold' },
  onboardingCard: { width: '100%', backgroundColor: '#fff', padding: 20, borderRadius: 20, elevation: 5, shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 10, alignItems: 'center' },
  photoPicker: { alignItems: 'center', marginBottom: 20 },
  regPhoto: { width: 120, height: 120, borderRadius: 60, backgroundColor: '#eee' },
  cardContainer: { width: '100%', height: 480, alignItems: 'center' },
  card: { width: '90%', height: 480, backgroundColor: '#fff', borderRadius: 20, overflow: 'hidden', elevation: 5, shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 10, position: 'absolute' },
  cardImage: { width: '100%', height: 260, backgroundColor: '#eee' },
  cardInfoScroll: { padding: 15, width: '100%', height: 220 },
  cardName: { fontSize: 26, fontWeight: 'bold', color: '#333' },
  cardAge: { fontSize: 22, fontWeight: 'normal', color: '#666' },
  cardRole: { fontSize: 15, color: '#ff4b67', marginTop: 4, fontWeight: '600' },
  cardSubText: { fontSize: 14, color: '#555', marginTop: 6 },
  messageBubble: { backgroundColor: '#f1f3f5', padding: 10, borderRadius: 12, marginTop: 10, marginBottom: 20 },
  messageText: { fontSize: 14, color: '#444', fontStyle: 'italic' },
  actionContainer: { flexDirection: 'row', marginTop: 20, gap: 30 },
  circleButton: { width: 70, height: 70, borderRadius: 35, justifyContent: 'center', alignItems: 'center', elevation: 3 },
  iconText: { fontSize: 30, color: '#fff', fontWeight: 'bold' },
  logoutLink: { marginTop: 30 },
  likeLabel: { position: 'absolute', top: 40, left: 40, borderWidth: 4, borderColor: '#4caf50', padding: 5, borderRadius: 10, transform: [{ rotate: '-20deg' }] },
  likeText: { color: '#4caf50', fontSize: 32, fontWeight: 'bold' },
  nopeLabel: { position: 'absolute', top: 40, right: 40, borderWidth: 4, borderColor: '#f44336', padding: 5, borderRadius: 10, transform: [{ rotate: '20deg' }] },
  nopeText: { color: '#f44336', fontSize: 32, fontWeight: 'bold' },

  // モーダル用スタイル
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', alignItems: 'center' },
  modalContent: { width: '90%', alignItems: 'center' },
  matchTitle: { fontSize: 48, fontWeight: '900', color: '#ff4b67', fontStyle: 'italic', marginBottom: 10 },
  matchSubTitle: { fontSize: 18, color: '#fff', marginBottom: 40 },
  matchImagesContainer: { flexDirection: 'row', gap: -20, marginBottom: 60 },
  matchAvatar: { width: 140, height: 140, borderRadius: 70, borderWidth: 5, borderColor: '#fff' },
  modalMainButton: { width: '80%', height: 55, backgroundColor: '#ff4b67', borderRadius: 30, justifyContent: 'center', alignItems: 'center', marginBottom: 15 },
  modalSubButton: { width: '80%', height: 55, backgroundColor: 'transparent', borderRadius: 30, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: '#fff' },
  modalButtonText: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  modalButtonTextSecondary: { color: '#fff', fontSize: 18 },
  resetButton: { marginTop: 15, padding: 5 },
  resetButtonText: { color: '#ff4b67', fontSize: 14, textDecorationLine: 'underline' },
});