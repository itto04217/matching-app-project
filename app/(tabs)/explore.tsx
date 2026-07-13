import * as Device from 'expo-device';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { router, useFocusEffect } from 'expo-router';
import { onAuthStateChanged, User } from "firebase/auth";
import { addDoc, collection, doc, getDoc, getDocs, query, serverTimestamp, updateDoc, where } from "firebase/firestore";
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Image,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View
} from 'react-native';
import { auth, db } from '../../firebaseConfig';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const DEFAULT_IMAGE = "https://cdn.pixabay.com/photo/2015/10/05/22/37/blank-profile-picture-973460_1280.png";

// 2点間の距離(km)を計算する関数 (Haversine Formula)
function getDistance(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371; // 地球の半径 (km)
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) *
      Math.cos(lat2 * Math.PI / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export default function ExploreScreen() {
  const [user, setUser] = useState<User | null>(null);
  const [currentUserData, setCurrentUserData] = useState<any>(null);
  const [meetNearby, setMeetNearby] = useState(false);
  const [loading, setLoading] = useState(true);
  const [locationLoading, setLocationLoading] = useState(false);
  const [nearbyUsers, setNearbyUsers] = useState<any[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);

  // マッチングモーダル用のState
  const [showMatchModal, setShowMatchModal] = useState(false);
  const [matchedPartner, setMatchedPartner] = useState<any>(null);

  // 認証状態の監視
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        await fetchUserProfile(currentUser.uid);
      } else {
        setLoading(false);
      }
    });
    return unsubscribe;
  }, []);

  // プロフィールと「近くの人と会う」の設定取得
  const fetchUserProfile = async (uid: string) => {
    try {
      const userDoc = await getDoc(doc(db, "users", uid));
      if (userDoc.exists()) {
        const data = userDoc.data();
        setCurrentUserData(data);
        setMeetNearby(!!data.meetNearby);
        
        // すでに機能がONになっている場合は自動的に位置情報を更新して探す
        if (data.meetNearby) {
          await getCurrentLocationAndUpdate(uid);
        } else {
          setLoading(false);
        }
      } else {
        setLoading(false);
      }
    } catch (error) {
      console.error("Error fetching user profile:", error);
      setLoading(false);
    }
  };

  // 画面フォーカス時に位置情報更新と近くのユーザー再取得
  useFocusEffect(
    useCallback(() => {
      if (user && meetNearby) {
        getCurrentLocationAndUpdate(user.uid);
      }
    }, [user, meetNearby])
  );

  // 現在地の取得とFirestore更新・相手検索の実行
  const getCurrentLocationAndUpdate = async (uid: string) => {
    setLocationLoading(true);
    try {
      let { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert("許可エラー", "近くの人と会うには位置情報の許可が必要です。");
        setMeetNearby(false);
        await updateDoc(doc(db, "users", uid), { meetNearby: false });
        setLocationLoading(false);
        return;
      }

      // 現在地の測位
      let location = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced
      });

      const lat = location.coords.latitude;
      const lng = location.coords.longitude;

      await updateLocationAndFetch(uid, lat, lng);
    } catch (error) {
      console.error("Location error:", error);
      Alert.alert("エラー", "現在地の取得に失敗しました。GPSまたは端末設定を確認してください。");
      setLocationLoading(false);
    }
  };

  const updateLocationAndFetch = async (uid: string, lat: number, lng: number) => {
    try {
      console.log(`[Explore Debug] 自分の位置情報: 緯度=${lat}, 経度=${lng}`);
      // 1. 自身の位置情報と meetNearby フラグを更新
      await updateDoc(doc(db, "users", uid), {
        meetNearby: true,
        latitude: lat,
        longitude: lng,
        locationUpdatedAt: serverTimestamp(),
      });

      // 2. 自分が既にスワイプした相手のIDを取得
      const swipeQuery = query(collection(db, "swipes"), where("fromUserId", "==", uid));
      const swipeSnapshot = await getDocs(swipeQuery);
      const judgedUserIds = swipeSnapshot.docs.map(doc => doc.data().toUserId);
      console.log(`[Explore Debug] 自分が既にスワイプした相手の数: ${judgedUserIds.length}人 (IDリスト: ${JSON.stringify(judgedUserIds)})`);

      // 3. 他の「近くの人と会う」がONのユーザーを取得
      const usersQuery = query(collection(db, "users"), where("meetNearby", "==", true));
      const querySnapshot = await getDocs(usersQuery);
      console.log(`[Explore Debug] Firestore上で meetNearby=true の総ユーザー数: ${querySnapshot.size}人`);

      const list: any[] = [];
      querySnapshot.docs.forEach((userDoc) => {
        const uId = userDoc.id;
        const uData = userDoc.data();

        if (uId === uid) {
          console.log(`[Explore Debug] ユーザー ${uData.name || uId} (ID: ${uId}) は自分自身のため除外`);
          return;
        }

        const alreadySwiped = judgedUserIds.includes(uId);
        console.log(`[Explore Debug] 相手ユーザー判定: 名前=${uData.name || '未設定'}, ID=${uId}`);
        console.log(`  - 既にスワイプ済みか？: ${alreadySwiped ? 'はい' : 'いいえ'}`);
        console.log(`  - 位置情報が存在するか？: 緯度=${uData.latitude}, 経度=${uData.longitude}`);

        if (uData.name && !alreadySwiped) {
          if (uData.latitude !== undefined && uData.longitude !== undefined) {
            const partnerLat = Number(uData.latitude);
            const partnerLng = Number(uData.longitude);
            const dist = getDistance(lat, lng, partnerLat, partnerLng);
            console.log(`  - 計算された距離: ${dist.toFixed(2)} km`);
            if (dist <= 5) {
              console.log(`  => 半径5km以内のためリストに追加！`);
              list.push({
                id: uId,
                distance: dist.toFixed(1),
                ...uData
              });
            } else {
              console.log(`  => 5kmより遠いため除外`);
            }
          } else {
            console.log(`  => 相手の位置情報がありません`);
          }
        } else {
          console.log(`  => 名前が無いか、既にスワイプ済みのために除外`);
        }
      });

      setNearbyUsers(list);
      setCurrentIndex(0);
    } catch (error) {
      console.error("Error updating location & fetching users:", error);
    } finally {
      setLocationLoading(false);
      setLoading(false);
    }
  };

  // トグルスイッチのハンドリング
  const handleToggleSwitch = async (value: boolean) => {
    setMeetNearby(value);
    if (!user) return;

    if (value) {
      getCurrentLocationAndUpdate(user.uid);
    } else {
      setLocationLoading(true);
      try {
        await updateDoc(doc(db, "users", user.uid), {
          meetNearby: false,
        });
        setNearbyUsers([]);
      } catch (error) {
        console.error("Error disabling meetNearby:", error);
      } finally {
        setLocationLoading(false);
      }
    }
  };

  // LIKE / NOPE のボタン操作
  const handleAction = async (isLike: boolean) => {
    const targetUser = nearbyUsers[currentIndex];
    if (!user || !targetUser) return;

    console.log(`近くの人判定: ${user.uid} -> ${targetUser.id} (${isLike ? 'LIKE' : 'NOPE'})`);

    try {
      // 1. swipesコレクションに登録
      await addDoc(collection(db, "swipes"), {
        fromUserId: user.uid,
        toUserId: targetUser.id,
        type: isLike ? "like" : "nope",
        timestamp: serverTimestamp(),
      });

      // 2. LIKEの場合、相手のLIKEが存在するか確認
      if (isLike) {
        const q = query(
          collection(db, "swipes"),
          where("fromUserId", "==", targetUser.id),
          where("toUserId", "==", user.uid),
          where("type", "==", "like")
        );
        const querySnapshot = await getDocs(q);

        if (!querySnapshot.empty) {
          console.log("💖 マッチング成立しました！");
          setMatchedPartner(targetUser);
          setShowMatchModal(true);

          // matchesドキュメント作成
          await addDoc(collection(db, "matches"), {
            members: [user.uid, targetUser.id],
            timestamp: serverTimestamp(),
          });

          // プッシュ通知
          if (targetUser.pushToken) {
            sendPushNotification(targetUser.pushToken, currentUserData?.name || '誰か');
          } else {
            sendPushNotification(null, currentUserData?.name || '誰か');
          }
        }
      }
    } catch (error) {
      console.error("Error processing nearby action:", error);
      Alert.alert("エラー", "判定の処理中にエラーが発生しました。");
    } finally {
      // 次のユーザーに進める
      setCurrentIndex(prev => prev + 1);
    }
  };

  // 通知送信ロジック
  const sendPushNotification = async (expoPushToken: string | null, myName: string) => {
    const title = '💖 近くの人とマッチング成立！';
    const body = `${myName}さんとマッチしました！メッセージを送りましょう。`;

    if (!expoPushToken || Platform.OS === 'web' || !Device.isDevice) {
      if (Platform.OS === 'web') {
        alert(`🔔 通知: ${title}\n${body}`);
        return;
      }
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

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#ff4b67" />
      </View>
    );
  }

  if (!user) {
    return (
      <View style={styles.center}>
        <Text style={styles.message}>ログインしてください。</Text>
      </View>
    );
  }

  const hasNearbyUser = currentIndex < nearbyUsers.length;
  const currentNearbyUser = hasNearbyUser ? nearbyUsers[currentIndex] : null;

  return (
    <View style={styles.container}>
      <Text style={styles.title}>近くの人と会う</Text>

      {/* スイッチ切り替え */}
      <View style={styles.switchContainer}>
        <View style={{ flex: 1, marginRight: 10 }}>
          <Text style={styles.switchLabel}>近くの人と会う機能をONにする</Text>
          <Text style={styles.switchDesc}>
            ONにすると、GPSを使用して半径5km以内にいる同じくON状態のユーザーを探すことができます。
          </Text>
        </View>
        <Switch
          value={meetNearby}
          onValueChange={handleToggleSwitch}
          trackColor={{ false: '#767577', true: '#ffb3bc' }}
          thumbColor={meetNearby ? '#ff4b67' : '#f4f3f4'}
        />
      </View>

      {/* コンテンツ表示エリア */}
      {locationLoading ? (
        <View style={styles.subCenter}>
          <ActivityIndicator size="large" color="#ff4b67" />
          <Text style={styles.loadingText}>位置情報を更新して、近くのユーザーを探しています...</Text>
        </View>
      ) : !meetNearby ? (
        <View style={styles.subCenter}>
          <Text style={styles.emptyText}>
            「近くの人と会う」機能をONにして、身近なユーザーを見つけましょう！
          </Text>
        </View>
      ) : !hasNearbyUser ? (
        <View style={styles.subCenter}>
          <Text style={styles.emptyText}>
            半径5km以内に新しいユーザーは見つかりませんでした。
          </Text>
          <TouchableOpacity
            style={styles.refreshButton}
            onPress={() => getCurrentLocationAndUpdate(user.uid)}
          >
            <Text style={styles.refreshButtonText}>再読み込み</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.cardContainer}>
          <Text style={styles.alertText}>🚨 半径5km以内にユーザーが見つかりました！</Text>
          
          <View style={styles.card}>
            <Image
              source={{ uri: currentNearbyUser?.photoURL || DEFAULT_IMAGE }}
              style={styles.cardImage}
            />
            <View style={styles.distanceBadge}>
              <Text style={styles.distanceBadgeText}>📍 約 {currentNearbyUser?.distance} km先</Text>
            </View>

            <ScrollView style={styles.cardInfoScroll} showsVerticalScrollIndicator={false}>
              <Text style={styles.cardName}>
                {currentNearbyUser?.name}{' '}
                <Text style={styles.cardAge}>
                  {currentNearbyUser?.age ? `${currentNearbyUser?.age}歳` : ''}
                </Text>
              </Text>
              <Text style={styles.cardRole}>📍 {currentNearbyUser?.role || '未設定'}</Text>
              
              {currentNearbyUser?.hobby && (
                <Text style={styles.cardSubText}>🎨 趣味: {currentNearbyUser?.hobby}</Text>
              )}
              {currentNearbyUser?.favoritePlace && (
                <Text style={styles.cardSubText}>🏝️ 好きな場所: {currentNearbyUser?.favoritePlace}</Text>
              )}
              {currentNearbyUser?.message && (
                <View style={styles.messageBubble}>
                  <Text style={styles.messageText}>{currentNearbyUser?.message}</Text>
                </View>
              )}
            </ScrollView>
          </View>

          {/* LIKE / NOPE の選択ボタン */}
          <View style={styles.actionContainer}>
            <TouchableOpacity
              style={[styles.circleButton, { backgroundColor: '#ccc' }]}
              onPress={() => handleAction(false)}
            >
              <Text style={styles.iconText}>✕</Text>
              <Text style={styles.buttonLabel}>NOPE</Text>
            </TouchableOpacity>
            
            <TouchableOpacity
              style={[styles.circleButton, { backgroundColor: '#ff4b67' }]}
              onPress={() => handleAction(true)}
            >
              <Text style={styles.iconText}>❤️</Text>
              <Text style={styles.buttonLabel}>LIKE</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* マッチング成立時の全画面モーダル */}
      <Modal visible={showMatchModal} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.matchTitle}>IT'S A MATCH!</Text>
            <Text style={styles.matchSubTitle}>{matchedPartner?.name}さんと近くでマッチしました！</Text>
            
            <View style={styles.matchImagesContainer}>
              <Image
                source={{ uri: currentUserData?.photoURL || DEFAULT_IMAGE }}
                style={styles.matchAvatar}
              />
              <Image
                source={{ uri: matchedPartner?.photoURL || DEFAULT_IMAGE }}
                style={styles.matchAvatar}
              />
            </View>

            <TouchableOpacity 
              style={styles.modalMainButton} 
              onPress={() => {
                setShowMatchModal(false);
                router.push('/matches');
              }}>
              <Text style={styles.modalButtonText}>メッセージを送る</Text>
            </TouchableOpacity>
            
            <TouchableOpacity 
              style={styles.modalSubButton} 
              onPress={() => setShowMatchModal(false)}>
              <Text style={styles.modalButtonTextSecondary}>探索を続ける</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8f9fa', padding: 20, paddingTop: 60 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f8f9fa' },
  subCenter: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  title: { fontSize: 28, fontWeight: 'bold', color: '#333', marginBottom: 20, textAlign: 'center' },
  message: { fontSize: 16, color: '#666' },
  switchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    padding: 15,
    borderRadius: 15,
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 5,
    marginBottom: 20,
  },
  switchLabel: { fontSize: 16, fontWeight: 'bold', color: '#333', marginBottom: 4 },
  switchDesc: { fontSize: 12, color: '#777', lineHeight: 16 },
  loadingText: { marginTop: 15, fontSize: 14, color: '#666', textAlign: 'center' },
  emptyText: { fontSize: 16, color: '#888', textAlign: 'center', lineHeight: 24 },
  refreshButton: { marginTop: 20, backgroundColor: '#ff4b67', paddingVertical: 12, paddingHorizontal: 24, borderRadius: 25 },
  refreshButtonText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  cardContainer: { flex: 1, alignItems: 'center' },
  alertText: { fontSize: 16, fontWeight: 'bold', color: '#ff4b67', marginBottom: 12, textAlign: 'center' },
  card: { width: '100%', flex: 1, backgroundColor: '#fff', borderRadius: 20, overflow: 'hidden', elevation: 5, shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 10, marginBottom: 20 },
  cardImage: { width: '100%', height: '50%', minHeight: 200, backgroundColor: '#eee' },
  distanceBadge: { position: 'absolute', top: 15, right: 15, backgroundColor: 'rgba(0, 0, 0, 0.6)', paddingVertical: 6, paddingHorizontal: 12, borderRadius: 15 },
  distanceBadgeText: { color: '#fff', fontSize: 12, fontWeight: 'bold' },
  cardInfoScroll: { padding: 15 },
  cardName: { fontSize: 24, fontWeight: 'bold', color: '#333' },
  cardAge: { fontSize: 20, fontWeight: 'normal', color: '#666' },
  cardRole: { fontSize: 14, color: '#ff4b67', marginTop: 4, fontWeight: '600' },
  cardSubText: { fontSize: 14, color: '#555', marginTop: 6 },
  messageBubble: { backgroundColor: '#f1f3f5', padding: 10, borderRadius: 12, marginTop: 10, marginBottom: 20 },
  messageText: { fontSize: 14, color: '#444', fontStyle: 'italic' },
  actionContainer: { flexDirection: 'row', gap: 40, justifyContent: 'center', alignItems: 'center', marginBottom: 20 },
  circleButton: { width: 70, height: 70, borderRadius: 35, justifyContent: 'center', alignItems: 'center', elevation: 3, shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 5 },
  iconText: { fontSize: 24, color: '#fff', fontWeight: 'bold' },
  buttonLabel: { color: '#fff', fontSize: 10, fontWeight: 'bold', marginTop: 2 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', alignItems: 'center' },
  modalContent: { width: '90%', alignItems: 'center' },
  matchTitle: { fontSize: 48, fontWeight: '900', color: '#ff4b67', fontStyle: 'italic', marginBottom: 10 },
  matchSubTitle: { fontSize: 18, color: '#fff', marginBottom: 40, textAlign: 'center' },
  matchImagesContainer: { flexDirection: 'row', gap: -20, marginBottom: 60 },
  matchAvatar: { width: 140, height: 140, borderRadius: 70, borderWidth: 5, borderColor: '#fff' },
  modalMainButton: { width: '80%', height: 55, backgroundColor: '#ff4b67', borderRadius: 30, justifyContent: 'center', alignItems: 'center', marginBottom: 15 },
  modalSubButton: { width: '80%', height: 55, backgroundColor: 'transparent', borderRadius: 30, justifyContent: 'center', alignItems: 'center', borderWidth: 2, borderColor: '#fff' },
  modalButtonText: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  modalButtonTextSecondary: { color: '#fff', fontSize: 18 },
});
