import AsyncStorage from "@react-native-async-storage/async-storage";
import * as ImagePicker from "expo-image-picker";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useRef, useState } from "react";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import {
  Alert,
  Animated,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";

const WOD_KEY = "wod-log:daily-records";
const RM_KEY = "wod-log:one-rm-records";
const EXERCISE_KEY = "wod-log:one-rm-exercises";
const PRIVACY_POLICY_URL = "https://kyungit.github.io/wod-log/privacy-policy.html";
const SORT_ROW_HEIGHT = 44;
const DATE_PICKER_LEVEL_COLORS = {
  selected: "#111827",
  today: "#f8fafc",
  muted: "#9ca3af"
};

const LEVELS = ["Rxd", "A", "B", "C"];
const LEVEL_COLORS = {
  Rxd: "#ef4444",
  A: "#f97316",
  B: "#facc15",
  C: "#84cc16"
};

const DEFAULT_EXERCISES = [
  "Back Squat",
  "Front Squat",
  "Deadlift",
  "Clean",
  "Power Clean",
  "Snatch",
  "Power Snatch",
  "Clean & Jerk",
  "Strict Press",
  "Push Press",
  "Bench Press",
  "Overhead Squat"
];

const today = new Date();

function emptyDailyDraft() {
  return {
    level: "Rxd",
    resultType: "rounds",
    rounds: "",
    time: "",
    loadWeight: "",
    wodText: "",
    imageUri: ""
  };
}

function keyForDate(date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function dateFromKey(key) {
  return new Date(`${key}T00:00:00`);
}

function formatKoreanDate(key) {
  const [, month, day] = key.split("-");
  return `${Number(month)}월 ${Number(day)}일`;
}

function getMonthMatrix(monthDate) {
  const year = monthDate.getFullYear();
  const month = monthDate.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const lastDate = new Date(year, month + 1, 0).getDate();
  const cells = [];

  for (let i = 0; i < firstDay; i += 1) {
    cells.push(null);
  }
  for (let day = 1; day <= lastDate; day += 1) {
    cells.push(new Date(year, month, day));
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }

  return cells;
}

function monthDayDiff(fromKey, toKey) {
  const from = new Date(`${fromKey}T00:00:00`);
  const to = new Date(`${toKey}T00:00:00`);
  let months = (to.getFullYear() - from.getFullYear()) * 12 + to.getMonth() - from.getMonth();
  let anchor = new Date(from);
  anchor.setMonth(anchor.getMonth() + months);

  if (anchor > to) {
    months -= 1;
    anchor = new Date(from);
    anchor.setMonth(anchor.getMonth() + months);
  }

  const days = Math.max(0, Math.floor((to - anchor) / 86400000));
  if (months <= 0) {
    return `${days}\uc77c`;
  }
  return `${months}\uac1c\uc6d4`;
}

function sortRecords(records) {
  return [...records].sort((a, b) => b.date.localeCompare(a.date) || Number(b.id) - Number(a.id));
}

function latestDelta(records) {
  if (records.length < 2) {
    return "\uc774\uc804 \uae30\ub85d\uc774 \uc313\uc774\uba74 \ubcc0\ud654\ub7c9\uc744 \ubcf4\uc5ec\uc904\uac8c\uc694.";
  }

  const sorted = [...records].sort((a, b) => a.date.localeCompare(b.date) || Number(a.id) - Number(b.id));
  const previous = sorted[sorted.length - 2];
  const current = sorted[sorted.length - 1];
  const diff = Number(current.weight) - Number(previous.weight);
  const direction = diff >= 0 ? "\uc99d\uac00" : "\uac10\uc18c";

  return `${monthDayDiff(previous.date, current.date)} \uc804\ubcf4\ub2e4 ${Math.abs(diff)} lb ${direction}`;
}

export default function App() {
  const [activeTab, setActiveTab] = useState("calendar");
  const [monthDate, setMonthDate] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [dailyRecords, setDailyRecords] = useState({});
  const [selectedKey, setSelectedKey] = useState(keyForDate(today));
  const [editingDailyKey, setEditingDailyKey] = useState(keyForDate(today));
  const [editorOpen, setEditorOpen] = useState(false);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [draft, setDraft] = useState(emptyDailyDraft());
  const [exercises, setExercises] = useState(DEFAULT_EXERCISES);
  const [rmRecords, setRmRecords] = useState({});
  const [newExercise, setNewExercise] = useState("");
  const [exerciseModalOpen, setExerciseModalOpen] = useState(false);
  const [sortModalOpen, setSortModalOpen] = useState(false);
  const [rmModalOpen, setRmModalOpen] = useState(false);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [historyExercise, setHistoryExercise] = useState(DEFAULT_EXERCISES[0]);
  const [rmExercise, setRmExercise] = useState(DEFAULT_EXERCISES[0]);
  const [editingRecordId, setEditingRecordId] = useState(null);
  const [rmWeight, setRmWeight] = useState("");
  const [rmDate, setRmDate] = useState(keyForDate(today));

  useEffect(() => {
    loadStoredData();
  }, []);

  useEffect(() => {
    AsyncStorage.setItem(WOD_KEY, JSON.stringify(dailyRecords));
  }, [dailyRecords]);

  useEffect(() => {
    AsyncStorage.setItem(RM_KEY, JSON.stringify(rmRecords));
  }, [rmRecords]);

  useEffect(() => {
    AsyncStorage.setItem(EXERCISE_KEY, JSON.stringify(exercises));
  }, [exercises]);

  async function loadStoredData() {
    const [wodRaw, rmRaw, exercisesRaw] = await Promise.all([
      AsyncStorage.getItem(WOD_KEY),
      AsyncStorage.getItem(RM_KEY),
      AsyncStorage.getItem(EXERCISE_KEY)
    ]);

    if (wodRaw) {
      setDailyRecords(JSON.parse(wodRaw));
    }
    if (rmRaw) {
      setRmRecords(JSON.parse(rmRaw));
    }
    if (exercisesRaw) {
      const savedExercises = JSON.parse(exercisesRaw);
      if (savedExercises.length > 0) {
        setExercises(savedExercises);
        setRmExercise(savedExercises[0]);
      }
    }
  }

  function openDay(date) {
    const dateKey = keyForDate(date);
    const record = dailyRecords[dateKey];
    setSelectedKey(dateKey);
    setEditingDailyKey(dateKey);
    setDraft({
      ...emptyDailyDraft(),
      ...(record || {})
    });
    if (record) {
      setViewerOpen(true);
    } else {
      setEditorOpen(true);
    }
  }

  function editDailyRecord() {
    setViewerOpen(false);
    setEditingDailyKey(selectedKey);
    setDraft({
      ...emptyDailyDraft(),
      ...(dailyRecords[selectedKey] || {})
    });
    setEditorOpen(true);
  }

  async function pickImage(source) {
    const permission =
      source === "camera"
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      Alert.alert("권한 필요", "사진을 기록하려면 권한을 허용해주세요.");
      return;
    }

    const result =
      source === "camera"
        ? await ImagePicker.launchCameraAsync({ quality: 0.8 })
        : await ImagePicker.launchImageLibraryAsync({ quality: 0.8 });

    if (!result.canceled && result.assets?.[0]?.uri) {
      setDraft((current) => ({ ...current, imageUri: result.assets[0].uri }));
    }
  }

  function saveDailyRecord() {
    const hasContent =
      draft.wodText.trim() || draft.imageUri || draft.rounds.trim() || draft.time.trim() || draft.loadWeight.trim();

    if (!hasContent) {
      Alert.alert("기록 없음", "와드 내용이나 기록을 하나 이상 입력해주세요.");
      return;
    }

    setDailyRecords((current) => {
      const next = { ...current };
      if (editingDailyKey !== selectedKey) {
        delete next[editingDailyKey];
      }
      next[selectedKey] = {
        ...draft,
        wodText: draft.wodText.trim(),
        rounds: draft.rounds.trim(),
        time: draft.time.trim(),
        loadWeight: draft.loadWeight.trim(),
        updatedAt: new Date().toISOString()
      };
      return next;
    });
    setEditorOpen(false);
  }

  function removeDailyRecord() {
    setDailyRecords((current) => {
      const next = { ...current };
      delete next[selectedKey];
      delete next[editingDailyKey];
      return next;
    });
    setEditorOpen(false);
  }

  function addExercise() {
    const name = newExercise.trim();
    if (!name) {
      return;
    }
    if (!exercises.includes(name)) {
      setExercises((current) => [...current, name]);
    }
    setNewExercise("");
    setExerciseModalOpen(false);
  }

  function openRmModal(exercise, record = null) {
    setRmExercise(exercise);
    setEditingRecordId(record?.id || null);
    setRmWeight(record ? String(record.weight) : "");
    setRmDate(record?.date || keyForDate(today));
    setRmModalOpen(true);
  }

  function openHistoryModal(exercise) {
    setHistoryExercise(exercise);
    setHistoryModalOpen(true);
  }

  function saveOneRm() {
    const weight = Number(rmWeight);
    if (!weight || weight <= 0) {
      Alert.alert("무게 확인", "1RM 무게를 lb 단위 숫자로 입력해주세요.");
      return;
    }

    const nextRecord = {
      id: `${Date.now()}`,
      date: rmDate.trim() || keyForDate(today),
      weight
    };
    setRmRecords((current) => ({
      ...current,
      [rmExercise]: editingRecordId
        ? (current[rmExercise] || []).map((record) =>
            record.id === editingRecordId ? { ...record, date: nextRecord.date, weight } : record
          )
        : [...(current[rmExercise] || []), nextRecord]
    }));
    setEditingRecordId(null);
    setRmWeight("");
    setRmModalOpen(false);
  }

  function deleteOneRmRecord(exercise, recordId) {
    setRmRecords((current) => ({
      ...current,
      [exercise]: (current[exercise] || []).filter((record) => record.id !== recordId)
    }));
  }

  function confirmDeleteExercise(exercise) {
    Alert.alert("\uc6b4\ub3d9 \uc0ad\uc81c", `${exercise}\uc744 \uc0ad\uc81c\ud558\uc2dc\uaca0\uc2b5\ub2c8\uae4c?`, [
      { text: "\uc544\ub2c8\uc624", style: "cancel" },
      {
        text: "\uc608",
        style: "destructive",
        onPress: () => {
          setExercises((current) => current.filter((item) => item !== exercise));
          setRmRecords((current) => {
            const next = { ...current };
            delete next[exercise];
            return next;
          });
          if (historyExercise === exercise) {
            setHistoryModalOpen(false);
          }
        }
      }
    ]);
  }

  function saveExerciseOrder(nextOrder) {
    setExercises(nextOrder);
    setSortModalOpen(false);
  }

  const monthCells = useMemo(() => getMonthMatrix(monthDate), [monthDate]);
  const attendanceCount = useMemo(() => {
    const prefix = `${monthDate.getFullYear()}-${`${monthDate.getMonth() + 1}`.padStart(2, "0")}`;
    return Object.keys(dailyRecords).filter((dateKey) => dateKey.startsWith(prefix)).length;
  }, [dailyRecords, monthDate]);
  const tabSwipeResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) =>
          Math.abs(gesture.dx) > 16 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5,
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dx < -70 && activeTab === "calendar") {
            setActiveTab("oneRm");
          } else if (gesture.dx > 70 && activeTab === "oneRm") {
            setActiveTab("calendar");
          }
        }
      }),
    [activeTab]
  );

  return (
    <SafeAreaProvider>
      <SafeAreaView edges={["top", "bottom"]} style={styles.safeArea}>
        <StatusBar style="dark" />
        <View style={styles.appShell} {...tabSwipeResponder.panHandlers}>
          <TopTabs activeTab={activeTab} onChange={setActiveTab} />

          {activeTab === "calendar" ? (
            <CalendarScreen
              attendanceCount={attendanceCount}
              dailyRecords={dailyRecords}
              monthCells={monthCells}
              monthDate={monthDate}
              onChangeMonth={(offset) => setMonthDate(new Date(monthDate.getFullYear(), monthDate.getMonth() + offset, 1))}
              onOpenDay={openDay}
            />
          ) : (
            <OneRmScreen
              exercises={exercises}
              onAddExercise={() => setExerciseModalOpen(true)}
              onDeleteExercise={confirmDeleteExercise}
              onOpenSort={() => setSortModalOpen(true)}
              onOpenHistory={openHistoryModal}
              onOpenRmModal={openRmModal}
              rmRecords={rmRecords}
            />
          )}
        </View>

        <DailyRecordModal
          draft={draft}
          onChangeDraft={setDraft}
          onClose={() => setEditorOpen(false)}
          onPickImage={pickImage}
          onRemove={removeDailyRecord}
          onSave={saveDailyRecord}
          onSelectDate={setSelectedKey}
          selectedKey={selectedKey}
          visible={editorOpen}
        />
        <DailyRecordViewModal
          onClose={() => setViewerOpen(false)}
          onEdit={editDailyRecord}
          record={dailyRecords[selectedKey]}
          selectedKey={selectedKey}
          visible={viewerOpen}
        />
        <AddExerciseModal
          newExercise={newExercise}
          onAdd={addExercise}
          onChange={setNewExercise}
          onClose={() => setExerciseModalOpen(false)}
          visible={exerciseModalOpen}
        />
        <SortExerciseModal
          exercises={exercises}
          onClose={() => setSortModalOpen(false)}
          onSave={saveExerciseOrder}
          visible={sortModalOpen}
        />
        <OneRmRecordModal
          editing={Boolean(editingRecordId)}
          exercise={rmExercise}
          onChangeDate={setRmDate}
          onChangeWeight={setRmWeight}
          onClose={() => {
            setEditingRecordId(null);
            setRmModalOpen(false);
          }}
          onSave={saveOneRm}
          visible={rmModalOpen}
          weight={rmWeight}
          date={rmDate}
        />
        <OneRmHistoryModal
          exercise={historyExercise}
          onClose={() => setHistoryModalOpen(false)}
          onDelete={deleteOneRmRecord}
          onEdit={(record) => openRmModal(historyExercise, record)}
          records={rmRecords[historyExercise] || []}
          visible={historyModalOpen}
        />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function TopTabs({ activeTab, onChange }) {
  return (
    <View style={styles.topBar}>
      <View style={styles.tabPill}>
        <TabButton active={activeTab === "calendar"} label="달력" onPress={() => onChange("calendar")} />
        <TabButton active={activeTab === "oneRm"} label="1RM" onPress={() => onChange("oneRm")} />
      </View>
    </View>
  );
}

function CalendarScreen({ attendanceCount, dailyRecords, monthCells, monthDate, onChangeMonth, onOpenDay }) {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.calendarContent}>
      <View style={styles.header}>
        <View>
          <Text style={styles.monthTitle}>
            {monthDate.getFullYear() === today.getFullYear()
              ? `${monthDate.getMonth() + 1}월`
              : `${monthDate.getFullYear()}년 ${monthDate.getMonth() + 1}월`}
          </Text>
          <Text style={styles.attendance}>{attendanceCount}회 출석</Text>
        </View>
        <View style={styles.monthControls}>
          <Pressable style={styles.iconButton} onPress={() => onChangeMonth(-1)}>
            <Text style={styles.iconButtonText}>{"<"}</Text>
          </Pressable>
          <Pressable style={styles.iconButton} onPress={() => onChangeMonth(1)}>
            <Text style={styles.iconButtonText}>{">"}</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.weekRow}>
        {["일", "월", "화", "수", "목", "금", "토"].map((day) => (
          <Text key={day} style={styles.weekday}>
            {day}
          </Text>
        ))}
      </View>

      <View style={styles.calendarGrid}>
        {monthCells.map((date, index) => {
          const dateKey = date ? keyForDate(date) : `blank-${index}`;
          const record = date ? dailyRecords[dateKey] : null;
          const isToday = date && dateKey === keyForDate(today);

          return (
            <Pressable
              key={dateKey}
              disabled={!date}
              style={[styles.dayCell, isToday && styles.todayCell]}
              onPress={() => onOpenDay(date)}
            >
              {date ? (
                <>
                  <Text style={styles.dayNumber}>{date.getDate()}</Text>
                  <View style={styles.badgeSlot}>
                    {record?.level ? (
                      <View style={[styles.levelBadge, { backgroundColor: LEVEL_COLORS[record.level] }]}>
                        <Text style={styles.levelBadgeText}>{record.level}</Text>
                      </View>
                    ) : null}
                  </View>
                </>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

function OneRmScreen({ exercises, onAddExercise, onDeleteExercise, onOpenHistory, onOpenRmModal, onOpenSort, rmRecords }) {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.rmContent}>
      <View style={styles.pageHeader}>
        <View>
          <Text style={styles.pageTitle}>1RM</Text>
          <Text style={styles.pageSubtitle}>주요 리프트 기록을 한눈에 확인하세요.</Text>
        </View>
        <View style={styles.headerActions}>
          {/* <Pressable style={styles.headerIconButton} onPress={onOpenSort}>
            <Text style={styles.headerIconText}>≡</Text>
          </Pressable> */}
          <Pressable style={styles.headerIconButton} onPress={onAddExercise}>
            <Text style={styles.headerIconText}>＋</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.rmList}>
        {exercises.map((exercise) => {
          const records = sortRecords(rmRecords[exercise] || []);
          const latest = records[0];
          return (
            <Pressable
              key={exercise}
              style={styles.rmCard}
              onLongPress={() => onDeleteExercise(exercise)}
              onPress={() => onOpenHistory(exercise)}
            >
              <View style={styles.rmCardTop}>
                <View style={styles.rmTextBlock}>
                  <Text style={styles.rmExercise}>{exercise}</Text>
                  <Text style={styles.rmLatest}>{latest ? `${latest.weight} lb` : "-"}</Text>
                  <Text style={styles.rmDelta}>{latest ? latestDelta(records) : "기록 없음"}</Text>
                </View>
                <Pressable style={styles.addRecordButton} onPress={() => onOpenRmModal(exercise)}>
                  <Text style={styles.addRecordButtonText}>＋</Text>
                </Pressable>
              </View>
              {latest ? <Text style={styles.rmDateText}>최근 기록 : {latest.date}</Text> : null}
            </Pressable>
          );
        })}
      </View>
      <Pressable style={styles.privacyLink} onPress={() => Linking.openURL(PRIVACY_POLICY_URL)}>
        <Text style={styles.privacyLinkText}>개인정보처리방침</Text>
      </Pressable>
    </ScrollView>
  );
}

function DailyRecordModal({ draft, onChangeDraft, onClose, onPickImage, onRemove, onSave, onSelectDate, selectedKey, visible }) {
  const [datePickerOpen, setDatePickerOpen] = useState(false);

  return (
    <Modal animationType="slide" onRequestClose={onClose} visible={visible}>
      <SafeAreaView edges={["top", "bottom"]} style={styles.modalSafe}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <View>
              <Text style={styles.modalTitle}>{formatKoreanDate(selectedKey)} WOD</Text>
              <Text style={styles.modalSubtitle}>와드와 오늘 기록</Text>
            </View>
            <Pressable style={styles.closeButton} onPress={onClose}>
              <Text style={styles.closeText}>×</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.form}>
            <Text style={styles.label}>{"\ub0a0\uc9dc"}</Text>
            <Pressable style={styles.dateSelectButton} onPress={() => setDatePickerOpen(true)}>
              <Text style={styles.dateSelectText}>{formatKoreanDate(selectedKey)}</Text>
            </Pressable>
            <Text style={styles.label}>기록 등급</Text>
            <SegmentedControl
              options={LEVELS}
              value={draft.level}
              onChange={(level) => onChangeDraft((current) => ({ ...current, level }))}
            />
            {/* <Text style={styles.label}>{"\uc0ac\uc6a9 \ubb34\uac8c"}</Text> */}
            <TextInput
              onChangeText={(loadWeight) => onChangeDraft((current) => ({ ...current, loadWeight }))}
              placeholder="예: 95 lb"
              placeholderTextColor="#9ca3af"
              style={styles.input}
              value={draft.loadWeight}
            />

            <Text style={styles.label}>기록 방식</Text>
            <SegmentedControl
              options={[
                { label: "라운드", value: "rounds" },
                { label: "완주시간", value: "time" }
              ]}
              value={draft.resultType}
              onChange={(resultType) => onChangeDraft((current) => ({ ...current, resultType }))}
            />

            {draft.resultType === "rounds" ? (
              <TextInput
                autoCapitalize="characters"
                onChangeText={(rounds) => onChangeDraft((current) => ({ ...current, rounds }))}
                placeholder="예: 5R + 12"
                placeholderTextColor="#9ca3af"
                style={styles.input}
                value={draft.rounds}
              />
            ) : (
              <TextInput
                onChangeText={(time) => onChangeDraft((current) => ({ ...current, time }))}
                placeholder="예: 12:34"
                placeholderTextColor="#9ca3af"
                style={styles.input}
                value={draft.time}
              />
            )}

            <Text style={styles.label}>오늘의 WOD</Text>
            <TextInput
              multiline
              maxLength={20000}
              onChangeText={(wodText) => onChangeDraft((current) => ({ ...current, wodText }))}
              placeholder="와드 내용을 입력하세요"
              placeholderTextColor="#9ca3af"
              style={[styles.input, styles.textArea]}
              textAlignVertical="top"
              value={draft.wodText}
            />

            <View style={styles.photoActions}>
              <Pressable style={styles.secondaryButton} onPress={() => onPickImage("camera")}>
                <Text style={styles.secondaryButtonText}>사진 찍기</Text>
              </Pressable>
              <Pressable style={styles.secondaryButton} onPress={() => onPickImage("library")}>
                <Text style={styles.secondaryButtonText}>사진 선택</Text>
              </Pressable>
            </View>

            {draft.imageUri ? (
              <View style={styles.photoPreviewWrap}>
                <Image source={{ uri: draft.imageUri }} style={styles.photoPreview} resizeMode="contain" />
                <Pressable
                  style={styles.removeImageButton}
                  onPress={() => onChangeDraft((current) => ({ ...current, imageUri: "" }))}
                >
                  <Text style={styles.removeImageText}>사진 삭제</Text>
                </Pressable>
              </View>
            ) : null}
          </ScrollView>

          <View style={styles.modalActions}>
            <Pressable style={styles.deleteButton} onPress={onRemove}>
              <Text style={styles.deleteButtonText}>기록 삭제</Text>
            </Pressable>
            <Pressable style={styles.primaryButton} onPress={onSave}>
              <Text style={styles.primaryButtonText}>저장</Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
        <MiniDatePickerModal
          selectedKey={selectedKey}
          visible={datePickerOpen}
          onClose={() => setDatePickerOpen(false)}
          onSelect={(dateKey) => {
            onSelectDate(dateKey);
            setDatePickerOpen(false);
          }}
        />
      </SafeAreaView>
    </Modal>
  );
}

function DailyRecordViewModal({ onClose, onEdit, record, selectedKey, visible }) {
  if (!record) {
    return null;
  }

  const resultText = record.resultType === "time" ? record.time : record.rounds;

  return (
    <Modal animationType="fade" onRequestClose={onClose} transparent visible={visible}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable style={styles.dialog} onPress={(event) => event.stopPropagation()}>
          <View style={styles.dialogHeader}>
            <View>
              <Text style={styles.dialogTitle}>{formatKoreanDate(selectedKey)} WOD</Text>
              <Text style={styles.dialogSubtitle}>Saved record</Text>
            </View>
            <Pressable style={styles.dialogClose} onPress={onClose}>
              <Text style={styles.dialogCloseText}>×</Text>
            </Pressable>
          </View>

          <ScrollView style={styles.recordViewScroll}>
            <View style={styles.recordSummaryRow}>
              <View style={[styles.levelBadge, { backgroundColor: LEVEL_COLORS[record.level] }]}>
                <Text style={styles.levelBadgeText}>{record.level}</Text>
              </View>
              <View style={styles.recordSummaryTextBlock}>
                <View style={styles.recordDetailRow}>
                  <Text style={styles.recordDetailLabel}>{"\ub0b4 \uae30\ub85d"}</Text>
                  <Text style={styles.recordResultText}>{resultText || "-"}</Text>
                </View>
                <View style={styles.recordDetailRow}>
                  <Text style={styles.recordDetailLabel}>{"\uc0ac\uc6a9 \ubb34\uac8c"}</Text>
                  <Text style={styles.recordResultText}>{record.loadWeight || "-"}</Text>
                </View>
              </View>
            </View>

            {record.wodText ? <Text style={styles.recordWodText}>{record.wodText}</Text> : null}
            {record.imageUri ? <Image source={{ uri: record.imageUri }} style={styles.recordImage} resizeMode="contain" /> : null}
          </ScrollView>

          <Pressable style={styles.fullPrimaryButton} onPress={onEdit}>
            <Text style={styles.primaryButtonText}>수정</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function AddExerciseModal({ newExercise, onAdd, onChange, onClose, visible }) {
  return (
    <Modal animationType="fade" onRequestClose={onClose} transparent visible={visible}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable style={styles.dialog} onPress={(event) => event.stopPropagation()}>
          <View style={styles.dialogHeader}>
            <Text style={styles.dialogTitle}>운동 추가</Text>
            <Pressable style={styles.dialogClose} onPress={onClose}>
              <Text style={styles.dialogCloseText}>×</Text>
            </Pressable>
          </View>
          <TextInput
            autoFocus
            onChangeText={onChange}
            placeholder="예: Thruster"
            placeholderTextColor="#9ca3af"
            style={styles.input}
            value={newExercise}
          />
          <Pressable style={styles.fullPrimaryButton} onPress={onAdd}>
            <Text style={styles.primaryButtonText}>추가</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function SortExerciseModal({ exercises, onClose, onSave, visible }) {
  const [draftOrder, setDraftOrder] = useState(exercises);
  const [sortDragging, setSortDragging] = useState(false);
  const [activeExercise, setActiveExercise] = useState(null);
  const [activeIndex, setActiveIndex] = useState(null);
  const [hoverIndex, setHoverIndex] = useState(null);
  const draftOrderRef = useRef(exercises);
  const activeExerciseRef = useRef(null);
  const activeIndexRef = useRef(null);
  const hoverIndexRef = useRef(null);
  const latestDyRef = useRef(0);
  const longPressTimerRef = useRef(null);
  const startIndexRef = useRef(null);
  const dragY = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      setDraftOrder(exercises);
      draftOrderRef.current = exercises;
      activeExerciseRef.current = null;
      activeIndexRef.current = null;
      hoverIndexRef.current = null;
      latestDyRef.current = 0;
      startIndexRef.current = null;
      dragY.setValue(0);
      setActiveExercise(null);
      setActiveIndex(null);
      setHoverIndex(null);
      setSortDragging(false);
    }
  }, [dragY, exercises, visible]);

  function clearLongPressTimer() {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }

  function beginDrag(exercise, index) {
    activeExerciseRef.current = exercise;
    activeIndexRef.current = index;
    hoverIndexRef.current = index;
    startIndexRef.current = index;
    latestDyRef.current = 0;
    dragY.setValue(0);
    setActiveExercise(exercise);
    setActiveIndex(index);
    setHoverIndex(index);
    setSortDragging(true);
  }

  function finishDrag() {
    clearLongPressTimer();

    const exercise = activeExerciseRef.current;
    const fromIndex = activeIndexRef.current;
    const releaseIndex =
      fromIndex !== null
        ? Math.max(0, Math.min(draftOrderRef.current.length - 1, fromIndex + Math.round(latestDyRef.current / SORT_ROW_HEIGHT)))
        : hoverIndexRef.current;
    const toIndex = releaseIndex;

    if (exercise && fromIndex !== null && toIndex !== null && fromIndex !== toIndex) {
      const next = [...draftOrderRef.current];
      const currentIndex = next.indexOf(exercise);
      if (currentIndex >= 0) {
        const [moved] = next.splice(currentIndex, 1);
        next.splice(toIndex, 0, moved);
        draftOrderRef.current = next;
        setDraftOrder(next);
      }
    }

    activeExerciseRef.current = null;
    activeIndexRef.current = null;
    hoverIndexRef.current = null;
    startIndexRef.current = null;
    latestDyRef.current = 0;
    dragY.setValue(0);
    setActiveExercise(null);
    setActiveIndex(null);
    setHoverIndex(null);
    setSortDragging(false);
  }

  function createHandle(exercise, index) {
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponderCapture: () => true,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: () => {
        clearLongPressTimer();
        longPressTimerRef.current = setTimeout(() => beginDrag(exercise, index), 220);
      },
      onPanResponderMove: (_, gesture) => {
        if (!activeExerciseRef.current) {
          if (Math.abs(gesture.dy) > 8) {
            clearLongPressTimer();
          }
          return;
        }

        latestDyRef.current = gesture.dy;
        dragY.setValue(gesture.dy);
        const startIndex = startIndexRef.current ?? index;
        const nextHoverIndex = Math.max(
          0,
          Math.min(draftOrderRef.current.length - 1, startIndex + Math.round(gesture.dy / SORT_ROW_HEIGHT))
        );

        if (nextHoverIndex !== hoverIndexRef.current) {
          hoverIndexRef.current = nextHoverIndex;
          setHoverIndex(nextHoverIndex);
        }
      },
      onPanResponderRelease: () => {
        finishDrag();
      },
      onPanResponderTerminate: () => {
        finishDrag();
      }
    });
  }

  function getSortRowStyle(exercise, index) {
    if (!sortDragging || activeIndex === null || hoverIndex === null || exercise === activeExercise) {
      return styles.sortRow;
    }

    if (activeIndex < hoverIndex && index > activeIndex && index <= hoverIndex) {
      return [styles.sortRow, { transform: [{ translateY: -SORT_ROW_HEIGHT }] }];
    }

    if (activeIndex > hoverIndex && index >= hoverIndex && index < activeIndex) {
      return [styles.sortRow, { transform: [{ translateY: SORT_ROW_HEIGHT }] }];
    }

    return styles.sortRow;
  }

  return (
    <Modal animationType="fade" onRequestClose={onClose} transparent visible={visible}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable style={styles.dialog} onPress={(event) => event.stopPropagation()}>
          <View style={styles.dialogHeader}>
            <View>
              <Text style={styles.dialogTitle}>Sort exercises</Text>
              <Text style={styles.dialogSubtitle}>Drag the handle to reorder.</Text>
            </View>
            <Pressable style={styles.dialogClose} onPress={onClose}>
              <Text style={styles.dialogCloseText}>×</Text>
            </Pressable>
          </View>

          <ScrollView scrollEnabled={!sortDragging} style={styles.sortScroll} contentContainerStyle={styles.sortList}>
            <View style={[styles.sortListFrame, { height: draftOrder.length * SORT_ROW_HEIGHT }]}>
              {draftOrder.map((exercise, index) => {
                const panResponder = createHandle(exercise, index);
                const isActive = activeExercise === exercise;
                return (
                  <Animated.View
                    key={exercise}
                    style={[
                      getSortRowStyle(exercise, index),
                      { top: index * SORT_ROW_HEIGHT },
                      isActive && styles.sortRowGhost,
                      isActive && {
                        transform: [{ translateY: dragY }],
                        zIndex: 20
                      }
                    ]}
                  >
                    <View style={styles.dragHandle} {...panResponder.panHandlers}>
                      <Text style={styles.dragHandleText}>≡</Text>
                    </View>
                    <Text style={styles.sortExerciseName}>{exercise}</Text>
                  </Animated.View>
                );
              })}
            </View>
          </ScrollView>

          <View style={styles.sortActions}>
            <Pressable style={styles.sortCancelButton} onPress={onClose}>
              <Text style={styles.sortCancelText}>취소</Text>
            </Pressable>
            <Pressable style={styles.sortSaveButton} onPress={() => onSave(draftOrderRef.current)}>
              <Text style={styles.primaryButtonText}>저장</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function OneRmRecordModal({ date, editing, exercise, onChangeDate, onChangeWeight, onClose, onSave, visible, weight }) {
  const [datePickerOpen, setDatePickerOpen] = useState(false);

  return (
    <Modal animationType="fade" onRequestClose={onClose} transparent visible={visible}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable style={styles.dialog} onPress={(event) => event.stopPropagation()}>
          <View style={styles.dialogHeader}>
            <View>
              <Text style={styles.dialogTitle}>{exercise}</Text>
              <Text style={styles.dialogSubtitle}>{editing ? "Edit 1RM record" : "Add 1RM record"}</Text>
            </View>
            <Pressable style={styles.dialogClose} onPress={onClose}>
              <Text style={styles.dialogCloseText}>×</Text>
            </Pressable>
          </View>

          <Text style={styles.label}>Weight</Text>
          <TextInput
            autoFocus
            keyboardType="number-pad"
            onChangeText={onChangeWeight}
            placeholder="lb"
            placeholderTextColor="#9ca3af"
            style={styles.input}
            value={weight}
          />

          <Text style={styles.label}>Date</Text>
          <Pressable style={styles.dateSelectButton} onPress={() => setDatePickerOpen(true)}>
            <Text style={styles.dateSelectText}>{date}</Text>
          </Pressable>

          <Pressable style={styles.fullPrimaryButton} onPress={onSave}>
            <Text style={styles.primaryButtonText}>{editing ? "수정" : "저장"}</Text>
          </Pressable>
        </Pressable>
        <MiniDatePickerModal
          selectedKey={date}
          visible={datePickerOpen}
          onClose={() => setDatePickerOpen(false)}
          onSelect={(dateKey) => {
            onChangeDate(dateKey);
            setDatePickerOpen(false);
          }}
        />
      </Pressable>
    </Modal>
  );
}

function OneRmHistoryModal({ exercise, onClose, onDelete, onEdit, records, visible }) {
  const sortedRecords = sortRecords(records);

  return (
    <Modal animationType="fade" onRequestClose={onClose} transparent visible={visible}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable style={styles.dialog} onPress={(event) => event.stopPropagation()}>
          <View style={styles.dialogHeader}>
            <View>
              <Text style={styles.dialogTitle}>{exercise}</Text>
              <Text style={styles.dialogSubtitle}>Records</Text>
            </View>
            <Pressable style={styles.dialogClose} onPress={onClose}>
              <Text style={styles.dialogCloseText}>×</Text>
            </Pressable>
          </View>

          {sortedRecords.length === 0 ? (
            <Text style={styles.emptyHistoryText}>No records yet.</Text>
          ) : (
            <ScrollView style={styles.historyScroll} contentContainerStyle={styles.historyList}>
              {sortedRecords.map((record) => (
                <View key={record.id} style={styles.historyItem}>
                  <View>
                    <Text style={styles.historyWeightText}>{record.weight} lb</Text>
                    <Text style={styles.historyDateText}>{record.date}</Text>
                  </View>
                  <View style={styles.historyActions}>
                    <Pressable style={styles.historyActionButton} onPress={() => onEdit(record)}>
                      <Text style={styles.historyActionText}>{"\uc218\uc815"}</Text>
                    </Pressable>
                    <Pressable style={[styles.historyActionButton, styles.historyDeleteButton]} onPress={() => onDelete(exercise, record.id)}>
                      <Text style={styles.historyDeleteText}>{"\uc0ad\uc81c"}</Text>
                    </Pressable>
                  </View>
                </View>
              ))}
            </ScrollView>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function MiniDatePickerModal({ onClose, onSelect, selectedKey, visible }) {
  const selectedDate = dateFromKey(selectedKey || keyForDate(today));
  const [pickerMonth, setPickerMonth] = useState(new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1));
  const pickerCells = useMemo(() => getMonthMatrix(pickerMonth), [pickerMonth]);

  useEffect(() => {
    if (visible) {
      const nextDate = dateFromKey(selectedKey || keyForDate(today));
      setPickerMonth(new Date(nextDate.getFullYear(), nextDate.getMonth(), 1));
    }
  }, [selectedKey, visible]);

  return (
    <Modal animationType="fade" onRequestClose={onClose} transparent visible={visible}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable style={styles.datePickerDialog} onPress={(event) => event.stopPropagation()}>
          <View style={styles.datePickerHeader}>
            <Pressable style={styles.datePickerNavButton} onPress={() => setPickerMonth(new Date(pickerMonth.getFullYear(), pickerMonth.getMonth() - 1, 1))}>
              <Text style={styles.datePickerNavText}>{"<"}</Text>
            </Pressable>
            <Text style={styles.datePickerTitle}>
              {pickerMonth.getFullYear()}.{`${pickerMonth.getMonth() + 1}`.padStart(2, "0")}
            </Text>
            <Pressable style={styles.datePickerNavButton} onPress={() => setPickerMonth(new Date(pickerMonth.getFullYear(), pickerMonth.getMonth() + 1, 1))}>
              <Text style={styles.datePickerNavText}>{">"}</Text>
            </Pressable>
          </View>

          <View style={styles.datePickerWeekRow}>
            {["S", "M", "T", "W", "T", "F", "S"].map((day, index) => (
              <Text key={`${day}-${index}`} style={styles.datePickerWeekday}>
                {day}
              </Text>
            ))}
          </View>

          <View style={styles.datePickerGrid}>
            {pickerCells.map((date, index) => {
              const dateKey = date ? keyForDate(date) : `picker-empty-${index}`;
              const selected = date && dateKey === selectedKey;
              const current = date && dateKey === keyForDate(today);
              return (
                <Pressable
                  key={dateKey}
                  disabled={!date}
                  style={[styles.datePickerDay, selected && styles.datePickerDaySelected, current && !selected && styles.datePickerDayToday]}
                  onPress={() => date && onSelect(dateKey)}
                >
                  {date ? (
                    <Text
                      style={[
                        styles.datePickerDayText,
                        selected && styles.datePickerDayTextSelected
                      ]}
                    >
                      {date.getDate()}
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>

          <Pressable style={styles.datePickerCloseButton} onPress={onClose}>
            <Text style={styles.sortCancelText}>Close</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function SegmentedControl({ options, value, onChange }) {
  return (
    <View style={styles.segmented}>
      {options.map((option) => {
        const normalized = typeof option === "string" ? { label: option, value: option } : option;
        const active = normalized.value === value;
        return (
          <Pressable
            key={normalized.value}
            style={[styles.segment, active && styles.segmentActive]}
            onPress={() => onChange(normalized.value)}
          >
            <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{normalized.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function TabButton({ active, label, onPress }) {
  return (
    <Pressable style={[styles.tabButton, active && styles.tabButtonActive]} onPress={onPress}>
      <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#ffffff"
  },
  appShell: {
    flex: 1,
    backgroundColor: "#ffffff"
  },
  topBar: {
    backgroundColor: "#ffffff",
    borderBottomColor: "#f1f5f9",
    borderBottomWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 12
  },
  tabPill: {
    backgroundColor: "#f3f4f6",
    borderRadius: 999,
    flexDirection: "row",
    padding: 4
  },
  tabButton: {
    alignItems: "center",
    borderRadius: 999,
    flex: 1,
    justifyContent: "center",
    minHeight: 40
  },
  tabButtonActive: {
    backgroundColor: "#111827"
  },
  tabText: {
    color: "#6b7280",
    fontSize: 14,
    fontWeight: "800"
  },
  tabTextActive: {
    color: "#ffffff"
  },
  screen: {
    flex: 1,
    paddingHorizontal: 20
  },
  calendarContent: {
    paddingTop: 18,
    paddingBottom: 28
  },
  header: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 20
  },
  monthTitle: {
    color: "#111827",
    fontSize: 38,
    fontWeight: "900"
  },
  attendance: {
    color: "#6b7280",
    fontSize: 14,
    fontWeight: "700",
    marginTop: 2
  },
  monthControls: {
    flexDirection: "row",
    gap: 8
  },
  iconButton: {
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderColor: "#e5e7eb",
    borderRadius: 999,
    borderWidth: 1,
    height: 42,
    justifyContent: "center",
    width: 42
  },
  iconButtonText: {
    color: "#111827",
    fontSize: 22,
    fontWeight: "800",
    includeFontPadding: false,
    lineHeight: 22,
    textAlign: "center",
    textAlignVertical: "center"
  },
  weekRow: {
    flexDirection: "row",
    marginBottom: 8
  },
  weekday: {
    color: "#9ca3af",
    flex: 1,
    fontSize: 12,
    fontWeight: "800",
    textAlign: "center"
  },
  calendarGrid: {
    borderColor: "#e5e7eb",
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    overflow: "hidden"
  },
  dayCell: {
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderColor: "#eef2f7",
    borderRightWidth: 1,
    borderTopWidth: 1,
    height: 78,
    justifyContent: "space-between",
    paddingBottom: 10,
    paddingTop: 10,
    width: `${100 / 7}%`
  },
  todayCell: {
    backgroundColor: "#f8fafc"
  },
  dayNumber: {
    color: "#111827",
    fontSize: 14,
    fontWeight: "800",
    lineHeight: 18
  },
  badgeSlot: {
    alignItems: "center",
    height: 30,
    justifyContent: "center"
  },
  levelBadge: {
    alignItems: "center",
    borderRadius: 999,
    height: 28,
    justifyContent: "center",
    minWidth: 28,
    paddingHorizontal: 6
  },
  levelBadgeText: {
    color: "#111827",
    fontSize: 9,
    fontWeight: "900"
  },
  modalSafe: {
    flex: 1,
    backgroundColor: "#ffffff"
  },
  modalContainer: {
    flex: 1
  },
  modalHeader: {
    alignItems: "center",
    borderBottomColor: "#f1f5f9",
    borderBottomWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 16
  },
  modalTitle: {
    color: "#111827",
    fontSize: 24,
    fontWeight: "900"
  },
  modalSubtitle: {
    color: "#6b7280",
    fontSize: 13,
    fontWeight: "700",
    marginTop: 2
  },
  closeButton: {
    alignItems: "center",
    height: 42,
    justifyContent: "center",
    width: 42
  },
  closeText: {
    color: "#111827",
    fontSize: 32,
    lineHeight: 34
  },
  form: {
    paddingBottom: 24,
    paddingHorizontal: 20
  },
  label: {
    color: "#374151",
    fontSize: 13,
    fontWeight: "900",
    marginBottom: 8,
    marginTop: 16
  },
  segmented: {
    backgroundColor: "#f3f4f6",
    borderRadius: 12,
    flexDirection: "row",
    padding: 4
  },
  segment: {
    alignItems: "center",
    borderRadius: 9,
    flex: 1,
    paddingVertical: 10
  },
  segmentActive: {
    backgroundColor: "#111827"
  },
  segmentText: {
    color: "#6b7280",
    fontSize: 13,
    fontWeight: "900"
  },
  segmentTextActive: {
    color: "#ffffff"
  },
  input: {
    backgroundColor: "#ffffff",
    borderColor: "#e5e7eb",
    borderRadius: 12,
    borderWidth: 1,
    color: "#111827",
    fontSize: 15,
    fontWeight: "700",
    minHeight: 50,
    paddingHorizontal: 14
  },
  dateSelectButton: {
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderColor: "#e5e7eb",
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: "row",
    minHeight: 50,
    paddingHorizontal: 14
  },
  dateSelectText: {
    color: "#111827",
    fontSize: 15,
    fontWeight: "900"
  },
  textArea: {
    minHeight: 240,
    paddingTop: 12
  },
  photoActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 14
  },
  secondaryButton: {
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderColor: "#e5e7eb",
    borderRadius: 12,
    borderWidth: 1,
    flex: 1,
    paddingVertical: 13
  },
  secondaryButtonText: {
    color: "#111827",
    fontSize: 14,
    fontWeight: "900"
  },
  photoPreviewWrap: {
    marginTop: 16
  },
  photoPreview: {
    aspectRatio: 0.75,
    backgroundColor: "#f8fafc",
    borderRadius: 14,
    resizeMode: "contain",
    width: "100%"
  },
  recordViewScroll: {
    maxHeight: 460,
    marginTop: 12
  },
  recordSummaryRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    marginBottom: 14
  },
  recordSummaryTextBlock: {
    flex: 1,
    gap: 8
  },
  recordDetailRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12
  },
  recordDetailLabel: {
    color: "#6b7280",
    fontSize: 12,
    fontWeight: "900"
  },
  recordResultText: {
    color: "#111827",
    flex: 1,
    fontSize: 16,
    fontWeight: "900",
    textAlign: "right"
  },
  recordWodText: {
    backgroundColor: "#f8fafc",
    borderRadius: 14,
    color: "#111827",
    fontSize: 15,
    fontWeight: "700",
    lineHeight: 22,
    padding: 14
  },
  recordImage: {
    aspectRatio: 0.75,
    backgroundColor: "#f8fafc",
    borderRadius: 14,
    marginTop: 14,
    width: "100%"
  },
  removeImageButton: {
    alignItems: "center",
    marginTop: 8,
    paddingVertical: 10
  },
  removeImageText: {
    color: "#dc2626",
    fontSize: 14,
    fontWeight: "900"
  },
  modalActions: {
    borderTopColor: "#f1f5f9",
    borderTopWidth: 1,
    flexDirection: "row",
    gap: 10,
    padding: 16
  },
  primaryButton: {
    alignItems: "center",
    backgroundColor: "#111827",
    borderRadius: 12,
    flex: 1,
    justifyContent: "center",
    minHeight: 50,
    paddingHorizontal: 16
  },
  fullPrimaryButton: {
    alignItems: "center",
    backgroundColor: "#111827",
    borderRadius: 12,
    justifyContent: "center",
    marginTop: 18,
    minHeight: 50,
    paddingHorizontal: 16
  },
  primaryButtonText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "900"
  },
  deleteButton: {
    alignItems: "center",
    borderColor: "#fecaca",
    borderRadius: 12,
    borderWidth: 1,
    flex: 1,
    justifyContent: "center",
    minHeight: 50
  },
  deleteButtonText: {
    color: "#dc2626",
    fontSize: 15,
    fontWeight: "900"
  },
  rmContent: {
    paddingTop: 18,
    paddingBottom: 28
  },
  privacyLink: {
    alignSelf: "center",
    marginTop: 24,
    paddingHorizontal: 12,
    paddingVertical: 10
  },
  privacyLinkText: {
    color: "#6b7280",
    fontSize: 12,
    textDecorationLine: "underline"
  },
  pageHeader: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 18
  },
  pageTitle: {
    color: "#111827",
    fontSize: 34,
    fontWeight: "900"
  },
  pageSubtitle: {
    color: "#6b7280",
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 20,
    marginTop: 4
  },
  headerActions: {
    flexDirection: "row",
    gap: 8
  },
  headerIconButton: {
    alignItems: "center",
    backgroundColor: "#111827",
    borderRadius: 999,
    height: 44,
    justifyContent: "center",
    width: 44
  },
  headerIconText: {
    color: "#ffffff",
    fontSize: 24,
    fontWeight: "800",
    includeFontPadding: false,
    lineHeight: 25,
    textAlign: "center",
    textAlignVertical: "center"
  },
  rmList: {
    gap: 12
  },
  rmCard: {
    backgroundColor: "#ffffff",
    borderColor: "#e5e7eb",
    borderRadius: 16,
    borderWidth: 1,
    padding: 16
  },
  rmCardPressed: {
    backgroundColor: "#f8fafc"
  },
  rmCardTop: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 14
  },
  rmTextBlock: {
    flex: 1
  },
  rmExercise: {
    color: "#111827",
    fontSize: 16,
    fontWeight: "900"
  },
  rmLatest: {
    color: "#111827",
    fontSize: 30,
    fontWeight: "900",
    marginTop: 5
  },
  rmDelta: {
    color: "#6b7280",
    fontSize: 12,
    fontWeight: "800",
    lineHeight: 17,
    marginTop: 2
  },
  rmDateText: {
    color: "#9ca3af",
    fontSize: 12,
    fontWeight: "700",
    marginTop: 10
  },
  addRecordButton: {
    alignItems: "center",
    backgroundColor: "#f3f4f6",
    borderRadius: 999,
    height: 38,
    justifyContent: "center",
    width: 38
  },
  addRecordButtonText: {
    color: "#111827",
    fontSize: 24,
    fontWeight: "800",
    lineHeight: 26
  },
  overlay: {
    alignItems: "center",
    backgroundColor: "rgba(15, 23, 42, 0.28)",
    flex: 1,
    justifyContent: "center",
    padding: 20
  },
  dialog: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    maxHeight: "82%",
    padding: 18,
    width: "100%"
  },
  dialogHeader: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 4
  },
  dialogTitle: {
    color: "#111827",
    fontSize: 22,
    fontWeight: "900"
  },
  dialogSubtitle: {
    color: "#6b7280",
    fontSize: 13,
    fontWeight: "700",
    marginTop: 2
  },
  dialogClose: {
    alignItems: "center",
    height: 40,
    justifyContent: "center",
    width: 40
  },
  dialogCloseText: {
    color: "#111827",
    fontSize: 28,
    lineHeight: 30
  },
  datePickerDialog: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 16,
    width: "100%"
  },
  datePickerHeader: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 12
  },
  datePickerTitle: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900"
  },
  datePickerNavButton: {
    alignItems: "center",
    borderColor: "#e5e7eb",
    borderRadius: 999,
    borderWidth: 1,
    height: 36,
    justifyContent: "center",
    width: 36
  },
  datePickerNavText: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900",
    includeFontPadding: false,
    lineHeight: 18
  },
  datePickerWeekRow: {
    flexDirection: "row",
    marginBottom: 6
  },
  datePickerWeekday: {
    color: "#9ca3af",
    flex: 1,
    fontSize: 12,
    fontWeight: "900",
    textAlign: "center"
  },
  datePickerGrid: {
    flexDirection: "row",
    flexWrap: "wrap"
  },
  datePickerDay: {
    alignItems: "center",
    borderRadius: 999,
    height: 38,
    justifyContent: "center",
    marginVertical: 2,
    width: `${100 / 7}%`
  },
  datePickerDayToday: {
    backgroundColor: DATE_PICKER_LEVEL_COLORS.today
  },
  datePickerDaySelected: {
    backgroundColor: DATE_PICKER_LEVEL_COLORS.selected
  },
  datePickerDayText: {
    color: "#111827",
    fontSize: 14,
    fontWeight: "800"
  },
  datePickerDayTextSelected: {
    color: "#ffffff"
  },
  datePickerCloseButton: {
    alignItems: "center",
    borderColor: "#e5e7eb",
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: "center",
    marginTop: 14,
    minHeight: 44
  },
  sortScroll: {
    maxHeight: 420,
    marginTop: 12
  },
  sortList: {
    paddingBottom: 4
  },
  sortListFrame: {
    position: "relative"
  },
  sortRow: {
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderColor: "#e5e7eb",
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: "row",
    height: SORT_ROW_HEIGHT - 6,
    left: 0,
    paddingHorizontal: 8,
    position: "absolute",
    right: 0
  },
  sortRowGhost: {
    borderColor: "#111827",
    elevation: 8,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 14
  },
  dragHandle: {
    alignItems: "center",
    height: SORT_ROW_HEIGHT,
    justifyContent: "center",
    marginRight: 8,
    width: 34
  },
  dragHandleText: {
    color: "#6b7280",
    fontSize: 22,
    fontWeight: "900",
    includeFontPadding: false,
    lineHeight: 22
  },
  sortExerciseName: {
    color: "#111827",
    flex: 1,
    fontSize: 14,
    fontWeight: "900"
  },
  sortActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 16
  },
  sortCancelButton: {
    alignItems: "center",
    borderColor: "#e5e7eb",
    borderRadius: 12,
    borderWidth: 1,
    flex: 1,
    justifyContent: "center",
    minHeight: 48
  },
  sortCancelText: {
    color: "#111827",
    fontSize: 14,
    fontWeight: "900"
  },
  sortSaveButton: {
    alignItems: "center",
    backgroundColor: "#111827",
    borderRadius: 12,
    flex: 1,
    justifyContent: "center",
    minHeight: 48
  },
  emptyHistoryText: {
    color: "#6b7280",
    fontSize: 14,
    fontWeight: "700",
    marginTop: 18
  },
  historyList: {
    gap: 10,
    paddingTop: 14
  },
  historyScroll: {
    maxHeight: 360
  },
  historyItem: {
    alignItems: "center",
    borderColor: "#e5e7eb",
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    padding: 12
  },
  historyWeightText: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900"
  },
  historyDateText: {
    color: "#6b7280",
    fontSize: 12,
    fontWeight: "700",
    marginTop: 2
  },
  historyActions: {
    flexDirection: "row",
    gap: 8
  },
  historyActionButton: {
    alignItems: "center",
    backgroundColor: "#f3f4f6",
    borderRadius: 10,
    minHeight: 34,
    justifyContent: "center",
    paddingHorizontal: 10
  },
  historyDeleteButton: {
    backgroundColor: "#fef2f2"
  },
  historyActionText: {
    color: "#111827",
    fontSize: 12,
    fontWeight: "900"
  },
  historyDeleteText: {
    color: "#dc2626",
    fontSize: 12,
    fontWeight: "900"
  }
});
