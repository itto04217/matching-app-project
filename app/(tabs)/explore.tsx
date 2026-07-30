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
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import { auth, db } from '../../firebaseConfig';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const DEFAULT_IMAGE = "https://cdn.pixabay.com/photo/2015/10/05/22/37/blank-profile-picture-973460_1280.png";

const MBTI_OPTIONS = [
  'INTJ', 'INTP', 'ENTJ', 'ENTP',
  'INFJ', 'INFP', 'ENFJ', 'ENFP',
  'ISTJ', 'ISFJ', 'ESTJ', 'ESFJ',
  'ISTP', 'ISFP', 'ESTP', 'ESFP',
];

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
  const [allNearbyUsers, setAllNearbyUsers] = useState<any[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);

  // マッチングモーダル用のState
  const [showMatchModal, setShowMatchModal] = useState(false);
  const [matchedPartner, setMatchedPartner] = useState<any>(null);

  // 絞り込み用のState
  const [showFilterModal, setShowFilterModal] = useState(false);
  const [filterMinAge, setFilterMinAge] = useState('');
  const [filterMaxAge, setFilterMaxAge] = useState('');
  const [filterRole, setFilterRole] = useState('');
  const [filterHobby, setFilterHobby] = useState('');
  const [filterArea, setFilterArea] = useState('');
  const [filterMbti, setFilterMbti] = useState<string[]>([]);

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
      await updateDoc(doc(db, "users", uid), {
        meetNearby: true,
        latitude: lat,
        longitude: lng,
        locationUpdatedAt: serverTimestamp(),
      });

      const swipeQuery = query(collection(db, "swipes"), where("fromUserId", "==", uid));
      const swipeSnapshot = await getDocs(swipeQuery);
      const judgedUserIds = swipeSnapshot.docs.map(doc => doc.data().toUserId);

      const usersQuery = query(collection(db, "users"), where("meetNearby", "==", true));
      const querySnapshot = await getDocs(usersQuery);

      const list: any[] = [];
      querySnapshot.docs.forEach((userDoc) => {
        const uId = userDoc.id;
        const uData = userDoc.data();

        if (uId === uid) return;

        const alreadySwiped = judgedUserIds.includes(uId);

        if (uData.name && !alreadySwiped) {
          if (uData.latitude !== undefined && uData.longitude !== undefined) {
            const partnerLat = Number(uData.latitude);
            const partnerLng = Number(uData.longitude);
            const dist = getDistance(lat, lng, partnerLat, partnerLng);
            if (dist <= 5) {
              list.push({
                id: uId,
                distance: dist.toFixed(1),
                ...uData
              });
            }
          }
        }
      });

      setAllNearbyUsers(list);
      setNearbyUsers(applyFilters(list));
      setCurrentIndex(0);
    } catch (error) {
      console.error("Error updating location & fetching users:", error);
    } finally {
      setLocationLoading(false);
      setLoading(false);
    }
  };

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
        setAllNearbyUsers([]);
      } catch (error) {
        console.error("Error disabling meetNearby:", error);
      } finally {
        setLocationLoading(false);
      }
    }
  };

  const handleAction = async (isLike: boolean) => {
    const targetUser = nearbyUsers[currentIndex];
    if (!user || !targetUser) return;

    try {
      await addDoc(collection(db, "swipes"), {
        fromUserId: user.uid,
        toUserId: targetUser.id,
        type: isLike ? "like" : "nope",
        timestamp: serverTimestamp(),
      });

      if (isLike) {
        const q = query(
          collection(db, "swipes"),
          where("fromUserId", "==", targetUser.id),
          where("toUserId", "==", user.uid),
          where("type", "==", "like")
        );
        const querySnapshot = await getDocs(q);

        if (!querySnapshot.empty) {
          setMatchedPartner(targetUser);
          setShowMatchModal(true);

          await addDoc(collection(db, "matches"), {
            members: [user.uid, targetUser.id],
            timestamp: serverTimestamp(),
          });

          sendPushNotification(targetUser.pushToken || null, currentUserData?.name || '誰か');
        }
      }
    } catch (error) {
      console.error("Error processing nearby action:", error);
      Alert.alert("エラー", "判定の処理中にエラーが発生しました。");
    } finally {
      setCurrentIndex(prev => prev + 1);
    }
  };

  const sendPushNotification = async (expoPushToken: string | null, myName: string) => {
    const title = '💖 近くの人とマッチング成立！';
    const body = `${myName}さんとマッチしました！メッセージを送りましょう。`;

    if (!expoPushToken || Platform.OS === 'web' || !Device.isDevice) {
      if (Platform.OS !== 'web') {
        await Notifications.scheduleNotificationAsync({
          content: { title, body, sound: 'default', data: { screen: 'matches' } },
          trigger: null,
        });
      }
      return;
    }

    await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: expoPushToken, sound: 'default', title, body, data: { screen: 'matches' } }),
    });
  };

  // 現在の絞り込み条件を近くのユーザーリストに適用する
  const applyFilters = (baseList: any[]) => {
    const min = filterMinAge ? parseInt(filterMinAge, 10) : null;
    const max = filterMaxAge ? parseInt(filterMaxAge, 10) : null;
    const role = filterRole.trim().toLowerCase();
    const hobby = filterHobby.trim().toLowerCase();
    const area = filterArea.trim().toLowerCase();

    return baseList.filter((item) => {
      const ageNum = Number(item.age);

      if (min !== null && (isNaN(ageNum) || ageNum < min)) return false;
      if (max !== null && (isNaN(ageNum) || ageNum > max)) return false;
      if (role && !(item.role || '').toLowerCase().includes(role)) return false;
      if (hobby && !(item.hobby || '').toLowerCase().includes(hobby)) return false;
      if (area && !(item.area || '').toLowerCase().includes(area)) return false;
      if (filterMbti.length > 0 && !filterMbti.includes(item.mbti)) return false;

      return true;
    });
  };

  const activeFilterCount =
    (filterMinAge ? 1 : 0) +
    (filterMaxAge ? 1 : 0) +
    (filterRole.trim() ? 1 : 0) +
    (filterHobby.trim() ? 1 : 0) +
    (filterArea.trim() ? 1 : 0) +
    (filterMbti.length > 0 ? 1 : 0);

  const handleApplyFilters = () => {
    setNearbyUsers(applyFilters(allNearbyUsers));
    setCurrentIndex(0);
    setShowFilterModal(false);
  };

  const handleResetFilters = () => {
    setFilterMinAge('');
    setFilterMaxAge('');
    setFilterRole('');
    setFilterHobby('');
    setFilterArea('');
    setFilterMbti([]);
    setNearbyUsers(allNearbyUsers);
    setCurrentIndex(0);
  };

  const toggleFilterMbti = (value: string) => {
    setFilterMbti((previous) =>
      previous.includes(value)
        ? previous.filter((item) => item !== value)
        : [...previous, value]
    );
  };

  const renderFilterButton = () => (
    <TouchableOpacity
      style={styles.filterButton}
      onPress={() => setShowFilterModal(true)}
    >
      <Text style={styles.filterButtonText}>
        ⚙️ 絞り込み{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
      </Text>
    </TouchableOpacity>
  );

  const renderFilterModal = () => (
    <Modal
      visible={showFilterModal}
      transparent
      animationType="slide"
      onRequestClose={() => setShowFilterModal(false)}
    >
      <View style={styles.filterOverlay}>
        <View style={styles.filterCard}>
          <View style={styles.filterHeader}>
            <Text style={styles.filterTitle}>絞り込み</Text>
            <TouchableOpacity
              style={styles.closeButton}
              onPress={() => setShowFilterModal(false)}
            >
              <Text style={styles.closeButtonText}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.modalScroll}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.filterContent}>
              <Text style={styles.filterLabel}>年齢</Text>
              <View style={styles.ageRow}>
                <TextInput
                  style={[styles.input, styles.ageInput]}
                  placeholder="最小"
                  placeholderTextColor="#666"
                  value={filterMinAge}
                  onChangeText={setFilterMinAge}
                  keyboardType="numeric"
                />
                <Text style={styles.ageSeparator}>〜</Text>
                <TextInput
                  style={[styles.input, styles.ageInput]}
                  placeholder="最大"
                  placeholderTextColor="#666"
                  value={filterMaxAge}
                  onChangeText={setFilterMaxAge}
                  keyboardType="numeric"
                />
              </View>

              <Text style={styles.filterLabel}>MBTI（複数選択可）</Text>
              <View style={styles.mbtiContainer}>
                {MBTI_OPTIONS.map((item) => (
                  <TouchableOpacity
                    key={item}
                    style={[
                      styles.mbtiChip,
                      filterMbti.includes(item) && styles.mbtiChipSelected,
                    ]}
                    onPress={() => toggleFilterMbti(item)}
                  >
                    <Text
                      style={[
                        styles.mbtiChipText,
                        filterMbti.includes(item) && styles.mbtiChipTextSelected,
                      ]}
                    >
                      {item}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.filterLabel}>役割・肩書き</Text>
              <TextInput
                style={styles.input}
                placeholder="例：大学生、エンジニア"
                placeholderTextColor="#666"
                value={filterRole}
                onChangeText={setFilterRole}
              />

              <Text style={styles.filterLabel}>趣味</Text>
              <TextInput
                style={styles.input}
                placeholder="例：ドライブ、カフェ巡り"
                placeholderTextColor="#666"
                value={filterHobby}
                onChangeText={setFilterHobby}
              />

              <Text style={styles.filterLabel}>エリア</Text>
              <TextInput
                style={styles.input}
                placeholder="例：那覇周辺、北谷"
                placeholderTextColor="#666"
                value={filterArea}
                onChangeText={setFilterArea}
              />
            </View>
          </ScrollView>

          <View style={styles.filterFooter}>
            <TouchableOpacity
              style={styles.resetFilterButton}
              onPress={handleResetFilters}
            >
              <Text style={styles.resetFilterButtonText}>リセット</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.applyFilterButton}
              onPress={handleApplyFilters}
            >
              <Text style={styles.applyFilterButtonText}>この条件で表示</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );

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
          trackColor={{ false: '#D9DCE1', true: '#9FE3DB' }}
          thumbColor={meetNearby ? '#12B5A6' : '#f4f3f4'}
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
          <View style={styles.emptyIconCircle}>
            <Text style={styles.emptyIcon}>📍</Text>
          </View>
          <Text style={styles.emptyTitle}>近くの人を探そう</Text>
          <Text style={styles.emptyText}>
            上のスイッチをONにすると、{'\n'}
            半径5km以内にいるユーザーが表示されます。
          </Text>
        </View>
      ) : !hasNearbyUser ? (
        <View style={styles.subCenter}>
          <Text style={styles.emptyText}>
            {activeFilterCount > 0
              ? '条件に合う近くのユーザーはいません。'
              : '半径5km以内に新しいユーザーは見つかりませんでした。'}
          </Text>
          {renderFilterButton()}
          <TouchableOpacity
            style={styles.refreshButton}
            onPress={() => getCurrentLocationAndUpdate(user.uid)}
          >
            <Text style={styles.refreshButtonText}>再読み込み</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.cardContainer}>
          <View style={styles.filterBar}>
            <Text style={styles.alertText}>🚨 半径5km以内にユーザーが見つかりました！</Text>
            {renderFilterButton()}
          </View>
          
          {/* ★ カード情報（新項目を反映） */}
          <View style={styles.card}>
            <Image
              source={{ uri: currentNearbyUser?.photoURL || DEFAULT_IMAGE }}
              style={styles.cardImage}
            />
            <View style={styles.distanceBadge}>
              <Text style={styles.distanceBadgeText}>📍 約 {currentNearbyUser?.distance} km先</Text>
            </View>

            <ScrollView style={styles.cardInfoScroll} showsVerticalScrollIndicator={false}>
              <View style={styles.nameRow}>
                <Text style={styles.cardName}>
                  {currentNearbyUser?.name}{' '}
                  <Text style={styles.cardAge}>
                    {currentNearbyUser?.age ? `${currentNearbyUser?.age}歳` : ''}
                  </Text>
                </Text>
                {currentNearbyUser?.mbti && (
                  <View style={styles.mbtiBadge}>
                    <Text style={styles.mbtiBadgeText}>🧠 {currentNearbyUser.mbti}</Text>
                  </View>
                )}
              </View>

              <Text style={styles.cardRole}>
                📍 {currentNearbyUser?.role || '未設定'} {currentNearbyUser?.area ? `(${currentNearbyUser.area})` : ''}
              </Text>
              
              {currentNearbyUser?.favoriteMusic && (
                <Text style={styles.cardSubText}>🎵 音楽: {currentNearbyUser.favoriteMusic}</Text>
              )}
              {currentNearbyUser?.favoriteGames && (
                <Text style={styles.cardSubText}>🎮 ゲーム: {currentNearbyUser.favoriteGames}</Text>
              )}
              {currentNearbyUser?.hobby && (
                <Text style={styles.cardSubText}>🎨 趣味: {currentNearbyUser.hobby}</Text>
              )}
              {currentNearbyUser?.favoritePlace && (
                <Text style={styles.cardSubText}>🏝️ 行く場所: {currentNearbyUser.favoritePlace}</Text>
              )}
              {currentNearbyUser?.message && (
                <View style={styles.messageBubble}>
                  <Text style={styles.messageText}>{currentNearbyUser.message}</Text>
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

      {renderFilterModal()}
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
  emptyIconCircle: { width: 96, height: 96, borderRadius: 48, backgroundColor: '#DFF6F2', justifyContent: 'center', alignItems: 'center', marginBottom: 22 },
  emptyIcon: { fontSize: 42 },
  emptyTitle: { fontSize: 18, fontWeight: 'bold', color: '#1F2430', marginBottom: 10 },
  emptyText: { fontSize: 14, color: '#8A94A6', textAlign: 'center', lineHeight: 22 },
  refreshButton: { marginTop: 20, backgroundColor: '#ff4b67', paddingVertical: 12, paddingHorizontal: 24, borderRadius: 25 },
  refreshButtonText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  cardContainer: { flex: 1, alignItems: 'center' },
  alertText: { fontSize: 16, fontWeight: 'bold', color: '#ff4b67', marginBottom: 12, textAlign: 'center' },
  card: { width: '100%', flex: 1, backgroundColor: '#fff', borderRadius: 20, overflow: 'hidden', elevation: 5, shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 10, marginBottom: 20 },
  cardImage: { width: '100%', height: '45%', minHeight: 180, backgroundColor: '#eee' },
  distanceBadge: { position: 'absolute', top: 15, right: 15, backgroundColor: 'rgba(0, 0, 0, 0.6)', paddingVertical: 6, paddingHorizontal: 12, borderRadius: 15 },
  distanceBadgeText: { color: '#fff', fontSize: 12, fontWeight: 'bold' },
  cardInfoScroll: { padding: 15 },
  nameRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardName: { fontSize: 24, fontWeight: 'bold', color: '#333' },
  cardAge: { fontSize: 20, fontWeight: 'normal', color: '#666' },
  mbtiBadge: { backgroundColor: '#ffe3e8', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 10 },
  mbtiBadgeText: { color: '#ff4b67', fontWeight: 'bold', fontSize: 12 },
  cardRole: { fontSize: 14, color: '#ff4b67', marginTop: 4, fontWeight: '600' },
  cardSubText: { fontSize: 13, color: '#555', marginTop: 5 },
  messageBubble: { backgroundColor: '#f1f3f5', padding: 10, borderRadius: 12, marginTop: 10, marginBottom: 20 },
  messageText: { fontSize: 13, color: '#444', fontStyle: 'italic' },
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

  // 絞り込み関連
  filterBar: { width: '100%', alignItems: 'center', marginBottom: 12 },
  filterButton: {
    backgroundColor: '#fff',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#ff4b67',
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 4,
    marginTop: 10,
  },
  filterButtonText: { color: '#ff4b67', fontWeight: 'bold', fontSize: 14 },
  input: {
    width: '100%',
    height: 50,
    backgroundColor: '#fff',
    borderRadius: 10,
    paddingHorizontal: 15,
    paddingVertical: 10,
    marginBottom: 14,
    borderColor: '#aaa',
    borderWidth: 1,
    fontSize: 15,
    color: '#111',
  },
  mbtiContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 16, width: '100%' },
  mbtiChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 15,
    backgroundColor: '#e5e7e9',
    borderWidth: 1,
    borderColor: '#c7c9cc',
  },
  mbtiChipSelected: { backgroundColor: '#ff4b67', borderColor: '#ff4b67' },
  mbtiChipText: { fontSize: 13, color: '#222', fontWeight: '600' },
  mbtiChipTextSelected: { color: '#fff', fontWeight: 'bold' },
  filterOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  filterCard: {
    height: '85%',
    backgroundColor: '#fff',
    borderTopLeftRadius: 25,
    borderTopRightRadius: 25,
    overflow: 'hidden',
  },
  filterHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 18,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  filterTitle: { fontSize: 20, fontWeight: 'bold', color: '#222' },
  closeButton: {
    position: 'absolute',
    top: 12,
    right: 15,
    backgroundColor: 'rgba(0,0,0,0.5)',
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeButtonText: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  modalScroll: { flex: 1 },
  filterContent: { padding: 20 },
  filterLabel: { fontSize: 15, color: '#222', fontWeight: '700', marginBottom: 8, marginTop: 6 },
  ageRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  ageInput: { flex: 1, marginBottom: 0 },
  ageSeparator: { marginHorizontal: 12, fontSize: 16, color: '#666' },
  filterFooter: {
    flexDirection: 'row',
    gap: 12,
    padding: 15,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#eee',
  },
  resetFilterButton: {
    flex: 1,
    height: 50,
    borderRadius: 25,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#ff4b67',
  },
  resetFilterButtonText: { color: '#ff4b67', fontSize: 15, fontWeight: 'bold' },
  applyFilterButton: {
    flex: 2,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#ff4b67',
    justifyContent: 'center',
    alignItems: 'center',
  },
  applyFilterButtonText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
});