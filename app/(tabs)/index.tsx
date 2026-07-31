import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as ImagePicker from 'expo-image-picker';
import * as Notifications from 'expo-notifications';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  User,
} from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import React, {
  useCallback,
  useEffect,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Image,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { auth, db } from '../../firebaseConfig';

const { width: SCREEN_WIDTH } =
  Dimensions.get('window');

const SWIPE_THRESHOLD =
  SCREEN_WIDTH * 0.25;

const DEFAULT_IMAGE =
  'https://cdn.pixabay.com/photo/2015/10/05/22/37/blank-profile-picture-973460_1280.png';

const MBTI_OPTIONS = [
  'INTJ',
  'INTP',
  'ENTJ',
  'ENTP',
  'INFJ',
  'INFP',
  'ENFJ',
  'ENFP',
  'ISTJ',
  'ISFJ',
  'ESTJ',
  'ESFJ',
  'ISTP',
  'ISFP',
  'ESTP',
  'ESFP',
];

type LastSwipe = {
  swipeId: string;
  matchId?: string;
  cardIndex: number;
  targetUser: any;
};

export default function HomeScreen() {
  const [email, setEmail] =
    useState('');

  const [password, setPassword] =
    useState('');

  const [user, setUser] =
    useState<User | null>(null);

  const [loading, setLoading] =
    useState(true);

  const [isOnboarding, setIsOnboarding] =
    useState(false);

  const [
    showMatchModal,
    setShowMatchModal,
  ] = useState(false);

  const [
    matchedPartner,
    setMatchedPartner,
  ] = useState<any>(null);

  const [
    currentUserData,
    setCurrentUserData,
  ] = useState<any>(null);

  const [
    showProfileDetail,
    setShowProfileDetail,
  ] = useState(false);

  const [regName, setRegName] =
    useState('');

  const [regRole, setRegRole] =
    useState('');

  const [regPhoto, setRegPhoto] =
    useState(DEFAULT_IMAGE);

  const [regAge, setRegAge] =
    useState('');

  const [regHobby, setRegHobby] =
    useState('');

  const [
    regFavoritePlace,
    setRegFavoritePlace,
  ] = useState('');

  const [regMessage, setRegMessage] =
    useState('');

  const [regMbti, setRegMbti] =
    useState('');

  const [regArea, setRegArea] =
    useState('');

  const [
    regFavoriteMusic,
    setRegFavoriteMusic,
  ] = useState('');

  const [
    regFavoriteGames,
    setRegFavoriteGames,
  ] = useState('');

  const [uploading, setUploading] =
    useState(false);

  const [users, setUsers] =
    useState<any[]>([]);

  const [
    currentIndex,
    setCurrentIndex,
  ] = useState(0);

  const [lastSwipe, setLastSwipe] =
    useState<LastSwipe | null>(null);

  const [undoing, setUndoing] =
    useState(false);

  // 絞り込み前の全ユーザー（フィルタ適用のたびに参照する）
  const [allUsers, setAllUsers] =
    useState<any[]>([]);

  const [
    showFilterModal,
    setShowFilterModal,
  ] = useState(false);

  const [
    filterMinAge,
    setFilterMinAge,
  ] = useState('');

  const [
    filterMaxAge,
    setFilterMaxAge,
  ] = useState('');

  const [filterRole, setFilterRole] =
    useState('');

  const [filterHobby, setFilterHobby] =
    useState('');

  const [filterArea, setFilterArea] =
    useState('');

  const [filterMbti, setFilterMbti] =
    useState<string[]>([]);

  const translateX =
    useSharedValue(0);

  useEffect(() => {
    const unsubscribe =
      onAuthStateChanged(
        auth,
        async (currentUser) => {
          setCurrentIndex(0);
          setUsers([]);
          setAllUsers([]);
          setLastSwipe(null);
          setUser(currentUser);

          if (currentUser) {
            const userDoc =
              await getDoc(
                doc(
                  db,
                  'users',
                  currentUser.uid
                )
              );

            if (
              !userDoc.exists() ||
              !userDoc.data().name
            ) {
              setIsOnboarding(true);
            } else {
              setIsOnboarding(false);
              setCurrentUserData(
                userDoc.data()
              );

              await fetchUsers();

              registerForPushNotificationsAsync(
                currentUser.uid
              );
            }
          }

          setLoading(false);
        }
      );

    return unsubscribe;
  }, []);

  const registerForPushNotificationsAsync =
    async (uid: string) => {
      // web は expo-notifications 非対応のため対象外
      if (Platform.OS === 'web') {
        return;
      }

      try {
        const {
          status: existingStatus,
        } =
          await Notifications.getPermissionsAsync();

        let finalStatus =
          existingStatus;

        if (
          existingStatus !== 'granted'
        ) {
          const { status } =
            await Notifications.requestPermissionsAsync();

          finalStatus = status;
        }

        if (
          finalStatus !== 'granted'
        ) {
          return;
        }

        // プッシュトークンは実機のみ取得可能（シミュレータでは取得不可）
        if (!Device.isDevice) {
          return;
        }

        // EAS の projectId を明示（開発ビルドでのトークン取得に必要）
        const projectId =
          Constants.expoConfig?.extra?.eas
            ?.projectId ??
          Constants.easConfig?.projectId;

        const tokenResponse =
          await Notifications.getExpoPushTokenAsync(
            projectId
              ? { projectId }
              : undefined
          );

        await updateDoc(
          doc(db, 'users', uid),
          {
            pushToken:
              tokenResponse.data,
          }
        );
      } catch (error) {
        console.error(
          'プッシュトークン取得エラー:',
          error
        );
      }
    };

  // 現在の絞り込み条件をユーザーリストに適用する
  const applyFilters = (
    baseList: any[]
  ) => {
    const min = filterMinAge
      ? parseInt(filterMinAge, 10)
      : null;

    const max = filterMaxAge
      ? parseInt(filterMaxAge, 10)
      : null;

    const role = filterRole
      .trim()
      .toLowerCase();

    const hobby = filterHobby
      .trim()
      .toLowerCase();

    const area = filterArea
      .trim()
      .toLowerCase();

    return baseList.filter((item) => {
      const ageNum = Number(item.age);

      if (
        min !== null &&
        (isNaN(ageNum) || ageNum < min)
      ) {
        return false;
      }

      if (
        max !== null &&
        (isNaN(ageNum) || ageNum > max)
      ) {
        return false;
      }

      if (
        role &&
        !(item.role || '')
          .toLowerCase()
          .includes(role)
      ) {
        return false;
      }

      if (
        hobby &&
        !(item.hobby || '')
          .toLowerCase()
          .includes(hobby)
      ) {
        return false;
      }

      if (
        area &&
        !(item.area || '')
          .toLowerCase()
          .includes(area)
      ) {
        return false;
      }

      if (
        filterMbti.length > 0 &&
        !filterMbti.includes(item.mbti)
      ) {
        return false;
      }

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
    setUsers(applyFilters(allUsers));
    setCurrentIndex(0);
    setLastSwipe(null);
    setShowFilterModal(false);
  };

  const handleResetFilters = () => {
    setFilterMinAge('');
    setFilterMaxAge('');
    setFilterRole('');
    setFilterHobby('');
    setFilterArea('');
    setFilterMbti([]);
    setUsers(allUsers);
    setCurrentIndex(0);
    setLastSwipe(null);
  };

  const toggleFilterMbti = (
    value: string
  ) => {
    setFilterMbti((previous) =>
      previous.includes(value)
        ? previous.filter(
            (item) => item !== value
          )
        : [...previous, value]
    );
  };

  const fetchUsers = async () => {
    if (!auth.currentUser) {
      return;
    }

    try {
      const swipeQuery = query(
        collection(db, 'swipes'),
        where(
          'fromUserId',
          '==',
          auth.currentUser.uid
        )
      );

      const swipeSnapshot =
        await getDocs(swipeQuery);

      const judgedUserIds =
        swipeSnapshot.docs.map(
          (swipeDoc) =>
            swipeDoc.data().toUserId
        );

      const querySnapshot =
        await getDocs(
          collection(db, 'users')
        );

      const userList =
        querySnapshot.docs
          .map((userDoc) => ({
            id: userDoc.id,
            ...(userDoc.data() as any),
          }))
          .filter(
            (userItem) =>
              userItem.id !==
                auth.currentUser?.uid &&
              !judgedUserIds.includes(
                userItem.id
              ) &&
              !!userItem.name
          );

      setAllUsers(userList);
      setUsers(applyFilters(userList));
      setCurrentIndex(0);
    } catch (error) {
      console.error(
        'Fetch error:',
        error
      );
    }
  };

  const nextCard = useCallback(() => {
    translateX.value = 0;

    setCurrentIndex(
      (previousIndex) =>
        previousIndex + 1
    );
  }, []);

  const handleAction = async (
    isLike: boolean
  ): Promise<{
    swipeId: string;
    matchId?: string;
  } | null> => {
    const targetUser =
      users[currentIndex];

    if (!user || !targetUser) {
      return null;
    }

    try {
      const swipeReference =
        await addDoc(
          collection(db, 'swipes'),
          {
            fromUserId: user.uid,
            toUserId:
              targetUser.id,
            type: isLike
              ? 'like'
              : 'nope',
            timestamp:
              serverTimestamp(),
          }
        );

      let createdMatchId:
        | string
        | undefined;

      if (isLike) {
        const matchQuery = query(
          collection(db, 'swipes'),
          where(
            'fromUserId',
            '==',
            targetUser.id
          ),
          where(
            'toUserId',
            '==',
            user.uid
          ),
          where(
            'type',
            '==',
            'like'
          )
        );

        const matchSnapshot =
          await getDocs(matchQuery);

        if (!matchSnapshot.empty) {
          setMatchedPartner(
            targetUser
          );

          const matchReference =
            await addDoc(
              collection(
                db,
                'matches'
              ),
              {
                members: [
                  user.uid,
                  targetUser.id,
                ],
                timestamp:
                  serverTimestamp(),
              }
            );

          createdMatchId =
            matchReference.id;

          setShowMatchModal(true);

          sendPushNotification(
            targetUser.pushToken ||
              null,
            currentUserData?.name ||
              '誰か'
          );
        }
      }

      return {
        swipeId:
          swipeReference.id,
        matchId:
          createdMatchId,
      };
    } catch (error) {
      console.error(
        'Match process error:',
        error
      );

      Alert.alert(
        'エラー',
        'スワイプ情報を保存できませんでした。'
      );

      return null;
    }
  };

  const handleSwipeComplete =
    async (
      direction: 'left' | 'right'
    ) => {
      const targetUser =
        users[currentIndex];

      if (!targetUser) {
        return;
      }

      const swipeResult =
        await handleAction(
          direction === 'right'
        );

      if (!swipeResult) {
        translateX.value =
          withSpring(0);

        return;
      }

      setLastSwipe({
        swipeId:
          swipeResult.swipeId,
        matchId:
          swipeResult.matchId,
        cardIndex: currentIndex,
        targetUser,
      });

      nextCard();
    };

  const undoLastSwipe = async () => {
    if (
      !lastSwipe ||
      undoing
    ) {
      return;
    }

    setUndoing(true);

    try {
      if (lastSwipe.matchId) {
        await deleteDoc(
          doc(
            db,
            'matches',
            lastSwipe.matchId
          )
        );
      }

      await deleteDoc(
        doc(
          db,
          'swipes',
          lastSwipe.swipeId
        )
      );

      setCurrentIndex(
        lastSwipe.cardIndex
      );

      translateX.value = 0;
      setLastSwipe(null);
      setShowMatchModal(false);
      setMatchedPartner(null);
    } catch (error) {
      console.error(
        'Undo error:',
        error
      );

      Alert.alert(
        'やり直しエラー',
        'スワイプを元に戻せませんでした。Firestoreのルールを確認してください。'
      );
    } finally {
      setUndoing(false);
    }
  };

  const gesture = Gesture.Pan()
    .onUpdate((event) => {
      translateX.value =
        event.translationX;
    })
    .onEnd((event) => {
      if (
        Math.abs(
          event.translationX
        ) > SWIPE_THRESHOLD
      ) {
        const direction =
          event.translationX > 0
            ? 'right'
            : 'left';

        translateX.value =
          withSpring(
            direction === 'right'
              ? SCREEN_WIDTH
              : -SCREEN_WIDTH,
            {},
            () => {
              runOnJS(
                handleSwipeComplete
              )(direction);
            }
          );
      } else {
        translateX.value =
          withSpring(0);
      }
    });

  const animatedStyle =
    useAnimatedStyle(() => {
      const rotate = interpolate(
        translateX.value,
        [
          -SCREEN_WIDTH / 2,
          0,
          SCREEN_WIDTH / 2,
        ],
        [-10, 0, 10],
        Extrapolation.CLAMP
      );

      return {
        transform: [
          {
            translateX:
              translateX.value,
          },
          {
            rotate: `${rotate}deg`,
          },
        ],
      };
    });

  const likeOpacity =
    useAnimatedStyle(() => ({
      opacity: interpolate(
        translateX.value,
        [0, SWIPE_THRESHOLD],
        [0, 1],
        Extrapolation.CLAMP
      ),
    }));

  const nopeOpacity =
    useAnimatedStyle(() => ({
      opacity: interpolate(
        translateX.value,
        [
          -SWIPE_THRESHOLD,
          0,
        ],
        [1, 0],
        Extrapolation.CLAMP
      ),
    }));

  const sendPushNotification =
    async (
      expoPushToken:
        | string
        | null,
      myName: string
    ) => {
      const title =
        '💖 新しいマッチング！';

      const body =
        `${myName}さんとマッチしました！メッセージを送りましょう。`;

      if (
        !expoPushToken ||
        Platform.OS === 'web' ||
        !Device.isDevice
      ) {
        if (
          Platform.OS !== 'web'
        ) {
          await Notifications.scheduleNotificationAsync(
            {
              content: {
                title,
                body,
                sound:
                  'default',
                data: {
                  screen:
                    'matches',
                },
              },
              trigger: null,
            }
          );
        }

        return;
      }

      await fetch(
        'https://exp.host/--/api/v2/push/send',
        {
          method: 'POST',
          headers: {
            Accept:
              'application/json',
            'Content-Type':
              'application/json',
          },
          body: JSON.stringify({
            to: expoPushToken,
            sound: 'default',
            title,
            body,
            data: {
              screen: 'matches',
            },
          }),
        }
      );
    };

  const handleSignUp =
    async () => {
      try {
        await createUserWithEmailAndPassword(
          auth,
          email,
          password
        );
      } catch (error: any) {
        Alert.alert(
          '登録エラー',
          error.message
        );
      }
    };

  const handleLogin =
    async () => {
      try {
        await signInWithEmailAndPassword(
          auth,
          email,
          password
        );
      } catch (error: any) {
        Alert.alert(
          'ログインエラー',
          error.message
        );
      }
    };

  const handlePasswordReset =
    async () => {
      const emailString =
        email.trim();

      if (!emailString) {
        Alert.alert(
          'メールアドレスを入力してください',
          'Email欄にメールアドレスを入力した状態で押してください。'
        );

        return;
      }

      try {
        await sendPasswordResetEmail(
          auth,
          emailString
        );

        Alert.alert(
          'メール送信完了',
          `${emailString} 宛てに再設定リンクを送信しました。`
        );
      } catch (error: any) {
        Alert.alert(
          'エラー',
          error.message
        );
      }
    };

  const pickImage = async () => {
    try {
      const result =
        await ImagePicker.launchImageLibraryAsync(
          {
            mediaTypes: [
              'images',
            ],
            allowsEditing: true,
            aspect: [1, 1],
            quality: 0.2,
            base64: true,
          }
        );

      if (result.canceled) {
        return;
      }

      const asset =
        result.assets[0];

      if (!asset.base64) {
        Alert.alert(
          'エラー',
          '画像データを読み込めませんでした。別の画像を選択してください。'
        );

        return;
      }

      const imageData =
        `data:image/jpeg;base64,${asset.base64}`;

      const MAX_IMAGE_LENGTH =
        700000;

      if (
        imageData.length >
        MAX_IMAGE_LENGTH
      ) {
        Alert.alert(
          '画像サイズが大きすぎます',
          'より小さい画像を選択してください。'
        );

        return;
      }

      setRegPhoto(imageData);
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : '画像を読み込めませんでした。';

      console.error(
        '画像選択エラー:',
        error
      );

      Alert.alert(
        '画像選択エラー',
        message
      );
    }
  };

  const handleCompleteRegistration =
    async () => {
      if (
        !user ||
        !regName.trim() ||
        !regAge.trim()
      ) {
        Alert.alert(
          'エラー',
          '名前と年齢は必須です。'
        );

        return;
      }

      setUploading(true);

      try {
        const userData = {
          name: regName.trim(),
          role: regRole.trim(),
          age: regAge.trim(),
          hobby:
            regHobby.trim(),
          favoritePlace:
            regFavoritePlace.trim(),
          message:
            regMessage.trim(),
          mbti: regMbti,
          area: regArea.trim(),
          favoriteMusic:
            regFavoriteMusic.trim(),
          favoriteGames:
            regFavoriteGames.trim(),
          photoURL: regPhoto,
          visibleFields: [
            'role',
            'area',
            'mbti',
          ],
          createdAt:
            serverTimestamp(),
        };

        await setDoc(
          doc(
            db,
            'users',
            user.uid
          ),
          userData
        );

        setCurrentUserData(
          userData
        );

        setIsOnboarding(false);

        await fetchUsers();

        registerForPushNotificationsAsync(
          user.uid
        );
      } catch (error: any) {
        Alert.alert(
          'エラー',
          error.message
        );
      } finally {
        setUploading(false);
      }
    };

  const isVisible = (
    userItem: any,
    fieldKey: string
  ) => {
    const visibleList =
      userItem?.visibleFields || [
        'role',
        'area',
        'mbti',
      ];

    return visibleList.includes(
      fieldKey
    );
  };

  const renderMatchModal = () => (
    <Modal
      visible={showMatchModal}
      transparent
      animationType="fade"
      onRequestClose={() =>
        setShowMatchModal(false)
      }
    >
      <View style={styles.modalOverlay}>
        <View
          style={styles.modalContent}
        >
          <Text
            style={styles.matchTitle}
          >
            IT&apos;S A MATCH!
          </Text>

          <Text
            style={
              styles.matchSubTitle
            }
          >
            {matchedPartner?.name}
            さんとマッチしました！
          </Text>

          <View
            style={
              styles.matchImagesContainer
            }
          >
            <Image
              source={{
                uri:
                  currentUserData?.photoURL ||
                  DEFAULT_IMAGE,
              }}
              style={
                styles.matchAvatar
              }
            />

            <Image
              source={{
                uri:
                  matchedPartner?.photoURL ||
                  DEFAULT_IMAGE,
              }}
              style={
                styles.matchAvatar
              }
            />
          </View>

          <TouchableOpacity
            style={
              styles.modalMainButton
            }
            onPress={() =>
              setShowMatchModal(false)
            }
          >
            <Text
              style={
                styles.modalButtonText
              }
            >
              閉じる
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );

  const renderFilterModal = () => (
    <Modal
      visible={showFilterModal}
      transparent
      animationType="slide"
      onRequestClose={() =>
        setShowFilterModal(false)
      }
    >
      <View style={styles.modalOverlay}>
        <View style={styles.filterCard}>
          <View
            style={styles.filterHeader}
          >
            <Text
              style={styles.filterTitle}
            >
              絞り込み
            </Text>

            <TouchableOpacity
              style={styles.closeButton}
              onPress={() =>
                setShowFilterModal(false)
              }
            >
              <Text
                style={
                  styles.closeButtonText
                }
              >
                ✕
              </Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.modalScroll}
            showsVerticalScrollIndicator={
              false
            }
            keyboardShouldPersistTaps="handled"
          >
            <View
              style={
                styles.filterContent
              }
            >
              <Text
                style={
                  styles.filterLabel
                }
              >
                年齢
              </Text>

              <View
                style={styles.ageRow}
              >
                <TextInput
                  style={[
                    styles.input,
                    styles.ageInput,
                  ]}
                  placeholder="最小"
                  placeholderTextColor="#666"
                  value={filterMinAge}
                  onChangeText={
                    setFilterMinAge
                  }
                  keyboardType="numeric"
                />

                <Text
                  style={
                    styles.ageSeparator
                  }
                >
                  〜
                </Text>

                <TextInput
                  style={[
                    styles.input,
                    styles.ageInput,
                  ]}
                  placeholder="最大"
                  placeholderTextColor="#666"
                  value={filterMaxAge}
                  onChangeText={
                    setFilterMaxAge
                  }
                  keyboardType="numeric"
                />
              </View>

              <Text
                style={
                  styles.filterLabel
                }
              >
                MBTI（複数選択可）
              </Text>

              <View
                style={
                  styles.mbtiContainer
                }
              >
                {MBTI_OPTIONS.map(
                  (item) => (
                    <TouchableOpacity
                      key={item}
                      style={[
                        styles.mbtiChip,
                        filterMbti.includes(
                          item
                        ) &&
                          styles.mbtiChipSelected,
                      ]}
                      onPress={() =>
                        toggleFilterMbti(
                          item
                        )
                      }
                    >
                      <Text
                        style={[
                          styles.mbtiChipText,
                          filterMbti.includes(
                            item
                          ) &&
                            styles.mbtiChipTextSelected,
                        ]}
                      >
                        {item}
                      </Text>
                    </TouchableOpacity>
                  )
                )}
              </View>

              <Text
                style={
                  styles.filterLabel
                }
              >
                役割・肩書き
              </Text>

              <TextInput
                style={styles.input}
                placeholder="例：大学生、エンジニア"
                placeholderTextColor="#666"
                value={filterRole}
                onChangeText={
                  setFilterRole
                }
              />

              <Text
                style={
                  styles.filterLabel
                }
              >
                趣味
              </Text>

              <TextInput
                style={styles.input}
                placeholder="例：ドライブ、カフェ巡り"
                placeholderTextColor="#666"
                value={filterHobby}
                onChangeText={
                  setFilterHobby
                }
              />

              <Text
                style={
                  styles.filterLabel
                }
              >
                エリア
              </Text>

              <TextInput
                style={styles.input}
                placeholder="例：那覇周辺、北谷"
                placeholderTextColor="#666"
                value={filterArea}
                onChangeText={
                  setFilterArea
                }
              />
            </View>
          </ScrollView>

          <View style={styles.filterFooter}>
            <TouchableOpacity
              style={
                styles.resetFilterButton
              }
              onPress={
                handleResetFilters
              }
            >
              <Text
                style={
                  styles.resetFilterButtonText
                }
              >
                リセット
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={
                styles.applyFilterButton
              }
              onPress={
                handleApplyFilters
              }
            >
              <Text
                style={
                  styles.applyFilterButtonText
                }
              >
                この条件で表示
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );

  const renderFilterButton = () => (
    <TouchableOpacity
      style={styles.filterButton}
      onPress={() =>
        setShowFilterModal(true)
      }
    >
      <Text
        style={styles.filterButtonText}
      >
        ⚙️ 絞り込み
        {activeFilterCount > 0
          ? ` (${activeFilterCount})`
          : ''}
      </Text>
    </TouchableOpacity>
  );

  if (loading) {
    return (
      <View style={styles.container}>
        <ActivityIndicator
          size="large"
          color="#ff4b67"
        />
      </View>
    );
  }

  if (!user) {
    return (
      <View style={styles.authContainer}>
        <View style={styles.authInner}>
          <View style={styles.brandBlock}>
            <Text style={styles.brandMark}>
              Link{' '}
              <Text
                style={styles.brandMarkAccent}
              >
                U
              </Text>
            </Text>

            <Text style={styles.brandTagline}>
              同じ地元・キャンパスで、{'\n'}
              気の合う人とつながろう。
            </Text>
          </View>

          <TextInput
            style={styles.authInput}
            placeholder="メールアドレス"
            placeholderTextColor="#9AA0AA"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
          />

          <TextInput
            style={styles.authInput}
            placeholder="パスワード"
            placeholderTextColor="#9AA0AA"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
          />

          <TouchableOpacity
            style={styles.authPrimaryButton}
            onPress={handleLogin}
          >
            <Text
              style={styles.authPrimaryText}
            >
              ログイン
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.authSecondaryButton}
            onPress={handleSignUp}
          >
            <Text
              style={styles.authSecondaryText}
            >
              新規登録
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.authResetButton}
            onPress={handlePasswordReset}
          >
            <Text
              style={styles.authResetText}
            >
              パスワードを忘れた方はこちら
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (isOnboarding) {
    return (
      <ScrollView
        contentContainerStyle={
          styles.scrollContainer
        }
        keyboardShouldPersistTaps="handled"
      >
        <Text
          style={
            styles.onboardingTitle
          }
        >
          プロフィール設定
        </Text>

        <View
          style={
            styles.onboardingCard
          }
        >
          <TouchableOpacity
            onPress={pickImage}
            style={styles.photoPicker}
          >
            <Image
              source={{
                uri: regPhoto,
              }}
              style={styles.regPhoto}
            />

            <Text
              style={
                styles.photoPickerText
              }
            >
              写真を設定
            </Text>
          </TouchableOpacity>

          <Text
            style={styles.inputLabel}
          >
            名前（必須）
          </Text>

          <TextInput
            style={styles.input}
            placeholder="お名前"
            placeholderTextColor="#666"
            value={regName}
            onChangeText={setRegName}
          />

          <Text
            style={styles.inputLabel}
          >
            年齢（必須）
          </Text>

          <TextInput
            style={styles.input}
            placeholder="年齢"
            placeholderTextColor="#666"
            value={regAge}
            onChangeText={setRegAge}
            keyboardType="numeric"
          />

          <Text
            style={styles.inputLabel}
          >
            肩書き・役割
          </Text>

          <TextInput
            style={styles.input}
            placeholder="例：大学生、エンジニア"
            placeholderTextColor="#666"
            value={regRole}
            onChangeText={setRegRole}
          />

          <Text
            style={styles.inputLabel}
          >
            よく行くエリア
          </Text>

          <TextInput
            style={styles.input}
            placeholder="例：那覇周辺、北谷"
            placeholderTextColor="#666"
            value={regArea}
            onChangeText={setRegArea}
          />

          <Text
            style={styles.smallLabel}
          >
            MBTI選択
          </Text>

          <View
            style={
              styles.mbtiContainer
            }
          >
            {MBTI_OPTIONS.map(
              (item) => (
                <TouchableOpacity
                  key={item}
                  style={[
                    styles.mbtiChip,
                    regMbti ===
                      item &&
                      styles.mbtiChipSelected,
                  ]}
                  onPress={() =>
                    setRegMbti(
                      regMbti ===
                        item
                        ? ''
                        : item
                    )
                  }
                >
                  <Text
                    style={[
                      styles.mbtiChipText,
                      regMbti ===
                        item &&
                        styles.mbtiChipTextSelected,
                    ]}
                  >
                    {item}
                  </Text>
                </TouchableOpacity>
              )
            )}
          </View>

          <Text
            style={styles.inputLabel}
          >
            好きな音楽・アーティスト
          </Text>

          <TextInput
            style={styles.input}
            placeholder="例：邦ロック、Vaundy"
            placeholderTextColor="#666"
            value={
              regFavoriteMusic
            }
            onChangeText={
              setRegFavoriteMusic
            }
          />

          <Text
            style={styles.inputLabel}
          >
            ハマっているゲーム・アニメ
          </Text>

          <TextInput
            style={styles.input}
            placeholder="例：Apex、スマブラ、アニメ"
            placeholderTextColor="#666"
            value={
              regFavoriteGames
            }
            onChangeText={
              setRegFavoriteGames
            }
          />

          <Text
            style={styles.inputLabel}
          >
            趣味
          </Text>

          <TextInput
            style={styles.input}
            placeholder="例：ドライブ、カフェ巡り"
            placeholderTextColor="#666"
            value={regHobby}
            onChangeText={setRegHobby}
          />

          <Text
            style={styles.inputLabel}
          >
            好きな場所
          </Text>

          <TextInput
            style={styles.input}
            placeholder="例：美ら海水族館、アメリカンビレッジ"
            placeholderTextColor="#666"
            value={
              regFavoritePlace
            }
            onChangeText={
              setRegFavoritePlace
            }
          />

          <Text
            style={styles.inputLabel}
          >
            一言メッセージ
          </Text>

          <TextInput
            style={[
              styles.input,
              styles.onboardingMessageInput,
            ]}
            placeholder="自己紹介メッセージを入力"
            placeholderTextColor="#666"
            value={regMessage}
            onChangeText={
              setRegMessage
            }
            multiline
            textAlignVertical="top"
          />

          <TouchableOpacity
            style={[
              styles.mainButton,
              uploading &&
                styles.uploadingButton,
            ]}
            onPress={
              handleCompleteRegistration
            }
            disabled={uploading}
          >
            <Text
              style={styles.buttonText}
            >
              {uploading
                ? '保存中...'
                : 'はじめる'}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    );
  }

  if (
    currentIndex >= users.length
  ) {
    return (
      <View style={styles.container}>
        <Text
          style={styles.noUsersText}
        >
          {activeFilterCount > 0
            ? '条件に合うユーザーはいません。'
            : '新しいユーザーはいません。'}
        </Text>

        {renderFilterButton()}

        <View style={{ height: 12 }} />

        <TouchableOpacity
          style={[
            styles.undoButtonLarge,
            (!lastSwipe ||
              undoing) &&
              styles.undoButtonDisabled,
          ]}
          onPress={undoLastSwipe}
          disabled={
            !lastSwipe || undoing
          }
        >
          <Text
            style={
              styles.undoButtonText
            }
          >
            {undoing
              ? '戻しています...'
              : '↶ 直前のスワイプを戻す'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() =>
            auth.signOut()
          }
        >
          <Text
            style={styles.logoutText}
          >
            ログアウト
          </Text>
        </TouchableOpacity>

        {renderMatchModal()}
        {renderFilterModal()}
      </View>
    );
  }

  const currentUser =
    users[currentIndex];

  return (
    <GestureHandlerRootView
      style={{ flex: 1 }}
    >
      <View style={styles.container}>
        <View style={styles.topBar}>
          <Text style={styles.wordmark}>
            Link{' '}
            <Text style={styles.wordmarkAccent}>
              U
            </Text>
          </Text>

          {renderFilterButton()}
        </View>

        <View
          style={styles.cardContainer}
        >
          <GestureDetector
            gesture={gesture}
          >
            <Animated.View
              style={[
                styles.card,
                animatedStyle,
              ]}
            >
              <Image
                source={{
                  uri:
                    currentUser.photoURL ||
                    DEFAULT_IMAGE,
                }}
                style={styles.cardImage}
              />

              <TouchableOpacity
                style={
                  styles.cardInfoArea
                }
                activeOpacity={0.9}
                onPress={() =>
                  setShowProfileDetail(
                    true
                  )
                }
              >
                <ScrollView
                  showsVerticalScrollIndicator={
                    false
                  }
                  pointerEvents="none"
                >
                  <View
                    style={styles.nameRow}
                  >
                    <Text
                      style={
                        styles.cardName
                      }
                    >
                      {currentUser.name}{' '}
                      <Text
                        style={
                          styles.cardAge
                        }
                      >
                        {currentUser.age
                          ? `${currentUser.age}歳`
                          : ''}
                      </Text>
                    </Text>

                    {isVisible(
                      currentUser,
                      'mbti'
                    ) &&
                    currentUser.mbti ? (
                      <View
                        style={
                          styles.mbtiBadge
                        }
                      >
                        <Text
                          style={
                            styles.mbtiBadgeText
                          }
                        >
                          🧠{' '}
                          {
                            currentUser.mbti
                          }
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  {(isVisible(
                    currentUser,
                    'role'
                  ) &&
                    currentUser.role) ||
                  (isVisible(
                    currentUser,
                    'area'
                  ) &&
                    currentUser.area) ? (
                    <Text
                      style={
                        styles.cardRole
                      }
                    >
                      📍{' '}
                      {isVisible(
                        currentUser,
                        'role'
                      )
                        ? currentUser.role
                        : ''}{' '}
                      {isVisible(
                        currentUser,
                        'area'
                      ) &&
                      currentUser.area
                        ? `(${currentUser.area})`
                        : ''}
                    </Text>
                  ) : null}

                  {isVisible(
                    currentUser,
                    'favoriteMusic'
                  ) &&
                  currentUser.favoriteMusic ? (
                    <Text
                      style={
                        styles.cardSubText
                      }
                    >
                      🎵 音楽：
                      {
                        currentUser.favoriteMusic
                      }
                    </Text>
                  ) : null}

                  {isVisible(
                    currentUser,
                    'favoriteGames'
                  ) &&
                  currentUser.favoriteGames ? (
                    <Text
                      style={
                        styles.cardSubText
                      }
                    >
                      🎮 ゲーム：
                      {
                        currentUser.favoriteGames
                      }
                    </Text>
                  ) : null}

                  {isVisible(
                    currentUser,
                    'hobby'
                  ) &&
                  currentUser.hobby ? (
                    <Text
                      style={
                        styles.cardSubText
                      }
                    >
                      🎨 趣味：
                      {
                        currentUser.hobby
                      }
                    </Text>
                  ) : null}

                  {isVisible(
                    currentUser,
                    'favoritePlace'
                  ) &&
                  currentUser.favoritePlace ? (
                    <Text
                      style={
                        styles.cardSubText
                      }
                    >
                      🏝️ 行く場所：
                      {
                        currentUser.favoritePlace
                      }
                    </Text>
                  ) : null}

                  {isVisible(
                    currentUser,
                    'custom'
                  ) &&
                  currentUser.customTitle &&
                  currentUser.customContent ? (
                    <Text
                      style={
                        styles.cardSubText
                      }
                    >
                      ✨{' '}
                      {
                        currentUser.customTitle
                      }
                      ：
                      {
                        currentUser.customContent
                      }
                    </Text>
                  ) : null}

                  <Text
                    style={
                      styles.detailHint
                    }
                  >
                    🔍 タップして詳細プロフィールを見る
                  </Text>
                </ScrollView>
              </TouchableOpacity>

              <Animated.View
                style={[
                  styles.likeLabel,
                  likeOpacity,
                ]}
              >
                <Text
                  style={styles.likeText}
                >
                  LIKE
                </Text>
              </Animated.View>

              <Animated.View
                style={[
                  styles.nopeLabel,
                  nopeOpacity,
                ]}
              >
                <Text
                  style={styles.nopeText}
                >
                  NOPE
                </Text>
              </Animated.View>
            </Animated.View>
          </GestureDetector>
        </View>

        <View
          style={styles.actionContainer}
        >
          <TouchableOpacity
            style={[
              styles.circleButton,
              styles.nopeButton,
            ]}
            onPress={() => {
              translateX.value =
                withSpring(
                  -SCREEN_WIDTH,
                  {},
                  () => {
                    runOnJS(
                      handleSwipeComplete
                    )('left');
                  }
                );
            }}
          >
            <Text
              style={styles.nopeIcon}
            >
              ✕
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.circleButton,
              styles.undoCircleButton,
              (!lastSwipe ||
                undoing) &&
                styles.undoButtonDisabled,
            ]}
            onPress={undoLastSwipe}
            disabled={
              !lastSwipe || undoing
            }
          >
            <Text
              style={
                styles.undoCircleText
              }
            >
              ↶
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.circleButton,
              styles.likeButton,
            ]}
            onPress={() => {
              translateX.value =
                withSpring(
                  SCREEN_WIDTH,
                  {},
                  () => {
                    runOnJS(
                      handleSwipeComplete
                    )('right');
                  }
                );
            }}
          >
            <Text
              style={styles.iconText}
            >
              ❤️
            </Text>
          </TouchableOpacity>
        </View>

        <Modal
          visible={
            showProfileDetail
          }
          transparent
          animationType="slide"
          onRequestClose={() =>
            setShowProfileDetail(
              false
            )
          }
        >
          <View
            style={styles.modalOverlay}
          >
            <View
              style={styles.modalCard}
            >
              <TouchableOpacity
                style={
                  styles.closeButton
                }
                onPress={() =>
                  setShowProfileDetail(
                    false
                  )
                }
              >
                <Text
                  style={
                    styles.closeButtonText
                  }
                >
                  ✕
                </Text>
              </TouchableOpacity>

              <ScrollView
                style={
                  styles.modalScroll
                }
                showsVerticalScrollIndicator={
                  false
                }
              >
                <Image
                  source={{
                    uri:
                      currentUser.photoURL ||
                      DEFAULT_IMAGE,
                  }}
                  style={
                    styles.detailImage
                  }
                />

                <View
                  style={
                    styles.detailContent
                  }
                >
                  <View
                    style={
                      styles.detailHeaderRow
                    }
                  >
                    <Text
                      style={
                        styles.detailName
                      }
                    >
                      {
                        currentUser.name
                      }{' '}
                      <Text
                        style={
                          styles.detailAge
                        }
                      >
                        {currentUser.age
                          ? `${currentUser.age}歳`
                          : ''}
                      </Text>
                    </Text>

                    {currentUser.mbti && (
                      <View
                        style={
                          styles.mbtiBadgeLarge
                        }
                      >
                        <Text
                          style={
                            styles.mbtiBadgeTextLarge
                          }
                        >
                          🧠{' '}
                          {
                            currentUser.mbti
                          }
                        </Text>
                      </View>
                    )}
                  </View>

                  <Text
                    style={
                      styles.detailRole
                    }
                  >
                    📍{' '}
                    {currentUser.role ||
                      '未設定'}{' '}
                    {currentUser.area
                      ? `(${currentUser.area})`
                      : ''}
                  </Text>

                  <View
                    style={styles.divider}
                  />

                  {currentUser.favoriteMusic ? (
                    <View
                      style={
                        styles.detailItem
                      }
                    >
                      <Text
                        style={
                          styles.detailLabel
                        }
                      >
                        🎵 好きな音楽・アーティスト
                      </Text>

                      <Text
                        style={
                          styles.detailValue
                        }
                      >
                        {
                          currentUser.favoriteMusic
                        }
                      </Text>
                    </View>
                  ) : null}

                  {currentUser.favoriteGames ? (
                    <View
                      style={
                        styles.detailItem
                      }
                    >
                      <Text
                        style={
                          styles.detailLabel
                        }
                      >
                        🎮 ハマっているゲーム・アニメ
                      </Text>

                      <Text
                        style={
                          styles.detailValue
                        }
                      >
                        {
                          currentUser.favoriteGames
                        }
                      </Text>
                    </View>
                  ) : null}

                  {currentUser.hobby ? (
                    <View
                      style={
                        styles.detailItem
                      }
                    >
                      <Text
                        style={
                          styles.detailLabel
                        }
                      >
                        🎨 趣味
                      </Text>

                      <Text
                        style={
                          styles.detailValue
                        }
                      >
                        {
                          currentUser.hobby
                        }
                      </Text>
                    </View>
                  ) : null}

                  {currentUser.favoritePlace ? (
                    <View
                      style={
                        styles.detailItem
                      }
                    >
                      <Text
                        style={
                          styles.detailLabel
                        }
                      >
                        🏝️ よく行く場所・おすすめスポット
                      </Text>

                      <Text
                        style={
                          styles.detailValue
                        }
                      >
                        {
                          currentUser.favoritePlace
                        }
                      </Text>
                    </View>
                  ) : null}

                  {currentUser.customTitle &&
                  currentUser.customContent ? (
                    <View
                      style={
                        styles.detailItem
                      }
                    >
                      <Text
                        style={
                          styles.detailLabel
                        }
                      >
                        ✨{' '}
                        {
                          currentUser.customTitle
                        }
                      </Text>

                      <Text
                        style={
                          styles.detailValue
                        }
                      >
                        {
                          currentUser.customContent
                        }
                      </Text>
                    </View>
                  ) : null}

                  {currentUser.message ? (
                    <View
                      style={
                        styles.messageBubble
                      }
                    >
                      <Text
                        style={
                          styles.detailLabel
                        }
                      >
                        💬 自己紹介メッセージ
                      </Text>

                      <Text
                        style={
                          styles.messageText
                        }
                      >
                        {
                          currentUser.message
                        }
                      </Text>
                    </View>
                  ) : null}
                </View>
              </ScrollView>

              <View
                style={
                  styles.modalFooter
                }
              >
                <TouchableOpacity
                  style={
                    styles.closeModalButton
                  }
                  onPress={() =>
                    setShowProfileDetail(
                      false
                    )
                  }
                >
                  <Text
                    style={
                      styles.closeModalButtonText
                    }
                  >
                    閉じる
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>

        {renderMatchModal()}
        {renderFilterModal()}
      </View>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f8f9fa',
    padding: 20,
  },

  scrollContainer: {
    flexGrow: 1,
    backgroundColor: '#f8f9fa',
    padding: 20,
    paddingTop: 60,
    paddingBottom: 40,
    alignItems: 'center',
  },

  title: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#ff4b67',
    marginBottom: 40,
  },

  onboardingTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#222',
    marginBottom: 24,
  },

  wordmark: {
    fontSize: 22,
    fontWeight: '800',
    color: '#1F2430',
    letterSpacing: 0.5,
  },

  wordmarkAccent: {
    color: '#ff4b67',
  },

  authContainer: {
    flex: 1,
    backgroundColor: '#f8f9fa',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },

  authInner: {
    width: '100%',
  },

  brandBlock: {
    alignItems: 'center',
    marginBottom: 40,
  },

  brandMark: {
    fontSize: 46,
    fontWeight: '800',
    color: '#1F2430',
    letterSpacing: 0.5,
  },

  brandMarkAccent: {
    color: '#ff4b67',
  },

  brandTagline: {
    marginTop: 14,
    fontSize: 15,
    lineHeight: 23,
    color: '#3A414D',
    textAlign: 'center',
  },

  authInput: {
    width: '100%',
    height: 54,
    backgroundColor: '#fff',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E3E6EA',
    paddingHorizontal: 18,
    fontSize: 16,
    color: '#111',
    marginBottom: 14,
  },

  authPrimaryButton: {
    width: '100%',
    height: 54,
    backgroundColor: '#ff4b67',
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 8,
    shadowColor: '#ff4b67',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },

  authPrimaryText: {
    color: '#fff',
    fontSize: 17,
    fontWeight: 'bold',
  },

  authSecondaryButton: {
    width: '100%',
    height: 54,
    backgroundColor: '#fff',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#ff4b67',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 12,
  },

  authSecondaryText: {
    color: '#ff4b67',
    fontSize: 16,
    fontWeight: 'bold',
  },

  authResetButton: {
    marginTop: 22,
    alignItems: 'center',
    paddingVertical: 4,
  },

  authResetText: {
    color: '#9AA0AA',
    fontSize: 14,
    fontWeight: '600',
  },

  inputLabel: {
    width: '100%',
    fontSize: 14,
    color: '#222',
    fontWeight: '700',
    marginBottom: 6,
  },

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

  onboardingMessageInput: {
    height: 90,
  },

  smallLabel: {
    alignSelf: 'flex-start',
    color: '#222',
    fontSize: 14,
    marginBottom: 10,
    fontWeight: '700',
  },

  mbtiContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginBottom: 16,
    width: '100%',
  },

  mbtiChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 15,
    backgroundColor: '#e5e7e9',
    borderWidth: 1,
    borderColor: '#c7c9cc',
  },

  mbtiChipSelected: {
    backgroundColor: '#ff4b67',
    borderColor: '#ff4b67',
  },

  mbtiChipText: {
    fontSize: 13,
    color: '#222',
    fontWeight: '600',
  },

  mbtiChipTextSelected: {
    color: '#fff',
    fontWeight: 'bold',
  },

  mainButton: {
    width: '100%',
    height: 50,
    backgroundColor: '#ff4b67',
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
    marginTop: 10,
  },

  subButton: {
    width: '100%',
    height: 50,
    backgroundColor: '#6c757d',
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },

  uploadingButton: {
    backgroundColor: '#ffb3bc',
  },

  buttonText: {
    color: '#fff',
    fontWeight: 'bold',
  },

  onboardingCard: {
    width: '100%',
    backgroundColor: '#fff',
    padding: 20,
    borderRadius: 20,
    elevation: 5,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 6,
  },

  photoPicker: {
    alignItems: 'center',
    marginBottom: 24,
  },

  regPhoto: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: '#ddd',
  },

  photoPickerText: {
    color: '#d92f4c',
    marginTop: 10,
    fontSize: 14,
    fontWeight: 'bold',
  },

  cardContainer: {
    width: '100%',
    height: 480,
    alignItems: 'center',
  },

  card: {
    width: '90%',
    height: 480,
    backgroundColor: '#fff',
    borderRadius: 20,
    overflow: 'hidden',
    elevation: 5,
    position: 'absolute',
  },

  cardImage: {
    width: '100%',
    height: 250,
    backgroundColor: '#eee',
  },

  cardInfoArea: {
    padding: 15,
    width: '100%',
    height: 230,
  },

  nameRow: {
    flexDirection: 'row',
    justifyContent:
      'space-between',
    alignItems: 'center',
  },

  cardName: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#333',
  },

  cardAge: {
    fontSize: 20,
    fontWeight: 'normal',
    color: '#666',
  },

  mbtiBadge: {
    backgroundColor: '#ffe3e8',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
  },

  mbtiBadgeText: {
    color: '#ff4b67',
    fontWeight: 'bold',
    fontSize: 12,
  },

  cardRole: {
    fontSize: 14,
    color: '#ff4b67',
    marginTop: 4,
    fontWeight: '600',
  },

  cardSubText: {
    fontSize: 13,
    color: '#555',
    marginTop: 4,
  },

  detailHint: {
    fontSize: 11,
    color: '#ff4b67',
    marginTop: 8,
    fontWeight: 'bold',
    textAlign: 'center',
  },

  actionContainer: {
    flexDirection: 'row',
    marginTop: 20,
    gap: 20,
    alignItems: 'center',
  },

  circleButton: {
    width: 66,
    height: 66,
    borderRadius: 33,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },

  nopeButton: {
    backgroundColor: '#fff',
    borderWidth: 1.5,
    borderColor: '#E3E6EA',
  },

  nopeIcon: {
    fontSize: 30,
    color: '#8A94A6',
    fontWeight: 'bold',
  },

  likeButton: {
    backgroundColor: '#ff4b67',
  },

  undoCircleButton: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#12B5A6',
  },

  undoCircleText: {
    fontSize: 30,
    color: '#fff',
    fontWeight: 'bold',
  },

  undoButtonDisabled: {
    opacity: 0.4,
  },

  iconText: {
    fontSize: 30,
    color: '#fff',
    fontWeight: 'bold',
  },

  logoutLink: {
    marginTop: 30,
  },

  logoutText: {
    marginTop: 20,
    color: '#555',
    fontWeight: '600',
  },

  noUsersText: {
    color: '#333',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 20,
  },

  undoButtonLarge: {
    backgroundColor: '#4d8df7',
    paddingHorizontal: 24,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },

  undoButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 15,
  },

  likeLabel: {
    position: 'absolute',
    top: 40,
    left: 40,
    borderWidth: 4,
    borderColor: '#4caf50',
    padding: 5,
    borderRadius: 10,
    transform: [
      { rotate: '-20deg' },
    ],
  },

  likeText: {
    color: '#4caf50',
    fontSize: 32,
    fontWeight: 'bold',
  },

  nopeLabel: {
    position: 'absolute',
    top: 40,
    right: 40,
    borderWidth: 4,
    borderColor: '#f44336',
    padding: 5,
    borderRadius: 10,
    transform: [
      { rotate: '20deg' },
    ],
  },

  nopeText: {
    color: '#f44336',
    fontSize: 32,
    fontWeight: 'bold',
  },

  modalOverlay: {
    flex: 1,
    backgroundColor:
      'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },

  modalCard: {
    height: '88%',
    backgroundColor: '#fff',
    borderTopLeftRadius: 25,
    borderTopRightRadius: 25,
    overflow: 'hidden',
  },

  closeButton: {
    position: 'absolute',
    top: 15,
    right: 15,
    zIndex: 999,
    backgroundColor:
      'rgba(0,0,0,0.5)',
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },

  closeButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },

  modalScroll: {
    flex: 1,
  },

  detailImage: {
    width: '100%',
    height: 280,
    backgroundColor: '#eee',
  },

  detailContent: {
    padding: 20,
  },

  detailHeaderRow: {
    flexDirection: 'row',
    justifyContent:
      'space-between',
    alignItems: 'center',
  },

  detailName: {
    fontSize: 26,
    fontWeight: 'bold',
    color: '#333',
  },

  detailAge: {
    fontSize: 22,
    fontWeight: 'normal',
    color: '#666',
  },

  mbtiBadgeLarge: {
    backgroundColor: '#ffe3e8',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },

  mbtiBadgeTextLarge: {
    color: '#ff4b67',
    fontWeight: 'bold',
    fontSize: 13,
  },

  detailRole: {
    fontSize: 15,
    color: '#ff4b67',
    fontWeight: '600',
    marginTop: 4,
  },

  divider: {
    height: 1,
    backgroundColor: '#eee',
    marginVertical: 15,
  },

  detailItem: {
    marginBottom: 15,
  },

  detailLabel: {
    fontSize: 13,
    color: '#555',
    fontWeight: 'bold',
    marginBottom: 4,
  },

  detailValue: {
    fontSize: 15,
    color: '#222',
    lineHeight: 22,
  },

  messageBubble: {
    backgroundColor: '#f8f9fa',
    padding: 12,
    borderRadius: 12,
    marginTop: 5,
  },

  messageText: {
    fontSize: 14,
    color: '#333',
    lineHeight: 20,
  },

  modalFooter: {
    padding: 15,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#eee',
  },

  closeModalButton: {
    backgroundColor: '#ff4b67',
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },

  closeModalButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },

  modalContent: {
    width: '90%',
    alignItems: 'center',
    alignSelf: 'center',
    marginBottom: 80,
  },

  matchTitle: {
    fontSize: 46,
    fontWeight: '900',
    color: '#ff4b67',
    fontStyle: 'italic',
    marginBottom: 10,
    textAlign: 'center',
  },

  matchSubTitle: {
    fontSize: 18,
    color: '#fff',
    marginBottom: 40,
    textAlign: 'center',
  },

  matchImagesContainer: {
    flexDirection: 'row',
    gap: -20,
    marginBottom: 60,
  },

  matchAvatar: {
    width: 140,
    height: 140,
    borderRadius: 70,
    borderWidth: 5,
    borderColor: '#fff',
  },

  modalMainButton: {
    width: '80%',
    height: 55,
    backgroundColor: '#ff4b67',
    borderRadius: 30,
    justifyContent: 'center',
    alignItems: 'center',
  },

  modalButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },

  resetButton: {
    marginTop: 15,
    padding: 5,
  },

  resetButtonText: {
    color: '#ff4b67',
    fontSize: 14,
    textDecorationLine:
      'underline',
  },

  topBar: {
    position: 'absolute',
    top: 52,
    left: 0,
    right: 0,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 10,
  },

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
  },

  filterButtonText: {
    color: '#ff4b67',
    fontWeight: 'bold',
    fontSize: 14,
  },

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

  filterTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#222',
  },

  filterContent: {
    padding: 20,
  },

  filterLabel: {
    fontSize: 15,
    color: '#222',
    fontWeight: '700',
    marginBottom: 8,
    marginTop: 6,
  },

  ageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },

  ageInput: {
    flex: 1,
    marginBottom: 0,
  },

  ageSeparator: {
    marginHorizontal: 12,
    fontSize: 16,
    color: '#666',
  },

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

  resetFilterButtonText: {
    color: '#ff4b67',
    fontSize: 15,
    fontWeight: 'bold',
  },

  applyFilterButton: {
    flex: 2,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#ff4b67',
    justifyContent: 'center',
    alignItems: 'center',
  },

  applyFilterButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
});