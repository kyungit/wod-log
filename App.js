import AsyncStorage from "@react-native-async-storage/async-storage";
import * as ImagePicker from "expo-image-picker";
import { StatusBar } from "expo-status-bar";
import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";

const WOD_KEY = "wod-log:daily-records";
const RM_KEY = "wod-log:one-rm-records";
const EXERCISE_KEY = "wod-log:one-rm-exercises";

const LEVELS = ["Rxd", "A", "B", "C"];
const LEVEL_COLORS = {
  Rxd: "#e53935",
  A: "#fb8c00",
  B: "#fdd835",
  C: "#8bc34a"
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

function keyForDate(date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatKoreanDate(key) {
  const [year, month, day] = key.split("-");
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
  let months =
    (to.getFullYear() - from.getFullYear()) * 12 + to.getMonth() - from.getMonth();
  let anchor = new Date(from);
  anchor.setMonth(anchor.getMonth() + months);

  if (anchor > to) {
    months -= 1;
    anchor = new Date(from);
    anchor.setMonth(anchor.getMonth() + months);
  }

  const days = Math.max(0, Math.floor((to - anchor) / 86400000));
  return `${months}개월 ${days}일`;
}

function latestDelta(records) {
  if (records.length < 2) {
    return "이전 기록이 쌓이면 변화량을 보여줄게요.";
  }

  const sorted = [...records].sort((a, b) => a.date.localeCompare(b.date));
  const previous = sorted[sorted.length - 2];
  const current = sorted[sorted.length - 1];
  const diff = Number(current.weight) - Number(previous.weight);
  const direction = diff >= 0 ? "증가" : "감소";

  return `${monthDayDiff(previous.date, current.date)} 전보다 ${Math.abs(diff)}lb ${direction}`;
}

export default function App() {
  const [activeTab, setActiveTab] = useState("calendar");
  const [monthDate, setMonthDate] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [dailyRecords, setDailyRecords] = useState({});
  const [selectedKey, setSelectedKey] = useState(keyForDate(today));
  const [editorOpen, setEditorOpen] = useState(false);
  const [draft, setDraft] = useState(emptyDailyDraft());
  const [exercises, setExercises] = useState(DEFAULT_EXERCISES);
  const [rmRecords, setRmRecords] = useState({});
  const [selectedExercise, setSelectedExercise] = useState(DEFAULT_EXERCISES[0]);
  const [newExercise, setNewExercise] = useState("");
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
        setSelectedExercise(savedExercises[0]);
      }
    }
  }

  function emptyDailyDraft() {
    return {
      level: "Rxd",
      resultType: "rounds",
      rounds: "",
      time: "",
      wodText: "",
      imageUri: ""
    };
  }

  function openDay(date) {
    const dateKey = keyForDate(date);
    setSelectedKey(dateKey);
    setDraft({
      ...emptyDailyDraft(),
      ...(dailyRecords[dateKey] || {})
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
      draft.wodText.trim() ||
      draft.imageUri ||
      draft.rounds.trim() ||
      draft.time.trim();

    if (!hasContent) {
      Alert.alert("기록 없음", "와드 내용이나 기록을 하나 이상 입력해주세요.");
      return;
    }

    setDailyRecords((current) => ({
      ...current,
      [selectedKey]: {
        ...draft,
        wodText: draft.wodText.trim(),
        rounds: draft.rounds.trim(),
        time: draft.time.trim(),
        updatedAt: new Date().toISOString()
      }
    }));
    setEditorOpen(false);
  }

  function removeDailyRecord() {
    setDailyRecords((current) => {
      const next = { ...current };
      delete next[selectedKey];
      return next;
    });
    setEditorOpen(false);
  }

  function addExercise() {
    const name = newExercise.trim();
    if (!name) {
      return;
    }
    if (exercises.includes(name)) {
      setSelectedExercise(name);
      setNewExercise("");
      return;
    }
    setExercises((current) => [...current, name]);
    setSelectedExercise(name);
    setNewExercise("");
  }

  function saveOneRm() {
    const weight = Number(rmWeight);
    if (!weight || weight <= 0) {
      Alert.alert("무게 확인", "1RM 무게를 lb 단위 숫자로 입력해주세요.");
      return;
    }

    const nextRecord = {
      id: `${Date.now()}`,
      date: rmDate,
      weight
    };
    setRmRecords((current) => ({
      ...current,
      [selectedExercise]: [...(current[selectedExercise] || []), nextRecord]
    }));
    setRmWeight("");
  }

  const monthCells = useMemo(() => getMonthMatrix(monthDate), [monthDate]);
  const attendanceCount = useMemo(() => {
    const prefix = `${monthDate.getFullYear()}-${`${monthDate.getMonth() + 1}`.padStart(2, "0")}`;
    return Object.keys(dailyRecords).filter((dateKey) => dateKey.startsWith(prefix)).length;
  }, [dailyRecords, monthDate]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <View style={styles.appShell}>
        {activeTab === "calendar" ? (
          <CalendarScreen
            attendanceCount={attendanceCount}
            dailyRecords={dailyRecords}
            monthCells={monthCells}
            monthDate={monthDate}
            onChangeMonth={(offset) =>
              setMonthDate(new Date(monthDate.getFullYear(), monthDate.getMonth() + offset, 1))
            }
            onOpenDay={openDay}
          />
        ) : (
          <OneRmScreen
            addExercise={addExercise}
            exercises={exercises}
            newExercise={newExercise}
            rmDate={rmDate}
            rmRecords={rmRecords}
            rmWeight={rmWeight}
            saveOneRm={saveOneRm}
            selectedExercise={selectedExercise}
            setNewExercise={setNewExercise}
            setRmDate={setRmDate}
            setRmWeight={setRmWeight}
            setSelectedExercise={setSelectedExercise}
          />
        )}

        <View style={styles.tabBar}>
          <TabButton active={activeTab === "calendar"} label="달력" onPress={() => setActiveTab("calendar")} />
          <TabButton active={activeTab === "oneRm"} label="1RM" onPress={() => setActiveTab("oneRm")} />
        </View>
      </View>

      <DailyRecordModal
        draft={draft}
        onChangeDraft={setDraft}
        onClose={() => setEditorOpen(false)}
        onPickImage={pickImage}
        onRemove={removeDailyRecord}
        onSave={saveDailyRecord}
        selectedKey={selectedKey}
        visible={editorOpen}
      />
    </SafeAreaView>
  );
}

function CalendarScreen({ attendanceCount, dailyRecords, monthCells, monthDate, onChangeMonth, onOpenDay }) {
  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <View>
          <Text style={styles.monthTitle}>{monthDate.getMonth() + 1}월</Text>
          <Text style={styles.attendance}>{attendanceCount}번 출석</Text>
        </View>
        <View style={styles.monthControls}>
          <Pressable style={styles.iconButton} onPress={() => onChangeMonth(-1)}>
            <Text style={styles.iconButtonText}>‹</Text>
          </Pressable>
          <Pressable style={styles.iconButton} onPress={() => onChangeMonth(1)}>
            <Text style={styles.iconButtonText}>›</Text>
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
                  {record?.level ? (
                    <View style={[styles.levelBadge, { backgroundColor: LEVEL_COLORS[record.level] }]}>
                      <Text style={styles.levelBadgeText}>{record.level}</Text>
                    </View>
                  ) : null}
                </>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function DailyRecordModal({ draft, onChangeDraft, onClose, onPickImage, onRemove, onSave, selectedKey, visible }) {
  return (
    <Modal animationType="slide" visible={visible}>
      <SafeAreaView style={styles.modalSafe}>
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
            <Text style={styles.label}>기록 등급</Text>
            <SegmentedControl
              options={LEVELS}
              value={draft.level}
              onChange={(level) => onChangeDraft((current) => ({ ...current, level }))}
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
                keyboardType="decimal-pad"
                onChangeText={(rounds) => onChangeDraft((current) => ({ ...current, rounds }))}
                placeholder="예: 5 + 12 reps"
                style={styles.input}
                value={draft.rounds}
              />
            ) : (
              <TextInput
                onChangeText={(time) => onChangeDraft((current) => ({ ...current, time }))}
                placeholder="예: 12:34"
                style={styles.input}
                value={draft.time}
              />
            )}

            <Text style={styles.label}>오늘의 WOD</Text>
            <TextInput
              multiline
              onChangeText={(wodText) => onChangeDraft((current) => ({ ...current, wodText }))}
              placeholder="와드 내용을 입력하세요"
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
                <Image source={{ uri: draft.imageUri }} style={styles.photoPreview} />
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
      </SafeAreaView>
    </Modal>
  );
}

function OneRmScreen({
  addExercise,
  exercises,
  newExercise,
  rmDate,
  rmRecords,
  rmWeight,
  saveOneRm,
  selectedExercise,
  setNewExercise,
  setRmDate,
  setRmWeight,
  setSelectedExercise
}) {
  const records = [...(rmRecords[selectedExercise] || [])].sort((a, b) => b.date.localeCompare(a.date));
  const latest = records[0];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.rmContent}>
      <Text style={styles.pageTitle}>1RM 기록</Text>
      <Text style={styles.pageSubtitle}>자주 재는 리프트를 기본으로 넣어뒀고, 원하는 항목은 직접 추가할 수 있어요.</Text>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.exerciseRow}>
        {exercises.map((exercise) => (
          <Pressable
            key={exercise}
            style={[styles.exerciseChip, selectedExercise === exercise && styles.exerciseChipActive]}
            onPress={() => setSelectedExercise(exercise)}
          >
            <Text style={[styles.exerciseChipText, selectedExercise === exercise && styles.exerciseChipTextActive]}>
              {exercise}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      <View style={styles.rmPanel}>
        <Text style={styles.rmExercise}>{selectedExercise}</Text>
        <Text style={styles.rmLatest}>{latest ? `${latest.weight}lb` : "아직 기록 없음"}</Text>
        <Text style={styles.rmDelta}>{latest ? latestDelta(records) : "첫 기록을 저장해보세요."}</Text>

        <View style={styles.inputRow}>
          <TextInput
            keyboardType="number-pad"
            onChangeText={setRmWeight}
            placeholder="1RM lb"
            style={[styles.input, styles.flexInput]}
            value={rmWeight}
          />
          <TextInput onChangeText={setRmDate} placeholder="YYYY-MM-DD" style={[styles.input, styles.dateInput]} value={rmDate} />
        </View>
        <Pressable style={styles.primaryButton} onPress={saveOneRm}>
          <Text style={styles.primaryButtonText}>1RM 저장</Text>
        </Pressable>
      </View>

      <View style={styles.addExerciseBox}>
        <Text style={styles.label}>운동 추가</Text>
        <View style={styles.inputRow}>
          <TextInput
            onChangeText={setNewExercise}
            placeholder="예: Thruster"
            style={[styles.input, styles.flexInput]}
            value={newExercise}
          />
          <Pressable style={styles.compactButton} onPress={addExercise}>
            <Text style={styles.compactButtonText}>추가</Text>
          </Pressable>
        </View>
      </View>

      <Text style={styles.sectionTitle}>기록 히스토리</Text>
      {records.length === 0 ? (
        <Text style={styles.emptyText}>저장된 1RM 기록이 없습니다.</Text>
      ) : (
        records.map((record) => (
          <View key={record.id} style={styles.historyRow}>
            <Text style={styles.historyDate}>{record.date}</Text>
            <Text style={styles.historyWeight}>{record.weight}lb</Text>
          </View>
        ))
      )}
    </ScrollView>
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
    backgroundColor: "#f7f4ef"
  },
  appShell: {
    flex: 1
  },
  screen: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 18
  },
  header: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 22
  },
  monthTitle: {
    color: "#111111",
    fontSize: 42,
    fontWeight: "900"
  },
  attendance: {
    color: "#66615a",
    fontSize: 15,
    fontWeight: "700",
    marginTop: 2
  },
  monthControls: {
    flexDirection: "row",
    gap: 10
  },
  iconButton: {
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderColor: "#1b1b1b",
    borderRadius: 8,
    borderWidth: 1,
    height: 42,
    justifyContent: "center",
    width: 42
  },
  iconButtonText: {
    color: "#111111",
    fontSize: 30,
    lineHeight: 32
  },
  weekRow: {
    flexDirection: "row",
    marginBottom: 8
  },
  weekday: {
    color: "#817a70",
    flex: 1,
    fontSize: 13,
    fontWeight: "800",
    textAlign: "center"
  },
  calendarGrid: {
    backgroundColor: "#ffffff",
    borderColor: "#1b1b1b",
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    overflow: "hidden"
  },
  dayCell: {
    alignItems: "center",
    aspectRatio: 0.82,
    borderColor: "#e2ded8",
    borderRightWidth: 1,
    borderTopWidth: 1,
    justifyContent: "flex-start",
    paddingTop: 9,
    width: `${100 / 7}%`
  },
  todayCell: {
    backgroundColor: "#f2f8f2"
  },
  dayNumber: {
    color: "#1c1c1c",
    fontSize: 14,
    fontWeight: "700"
  },
  levelBadge: {
    alignItems: "center",
    borderRadius: 999,
    height: 31,
    justifyContent: "center",
    marginTop: 8,
    minWidth: 31,
    paddingHorizontal: 5
  },
  levelBadgeText: {
    color: "#111111",
    fontSize: 10,
    fontWeight: "900"
  },
  tabBar: {
    backgroundColor: "#ffffff",
    borderTopColor: "#ddd7cf",
    borderTopWidth: 1,
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 12
  },
  tabButton: {
    alignItems: "center",
    borderColor: "#d4cec5",
    borderRadius: 8,
    borderWidth: 1,
    flex: 1,
    justifyContent: "center",
    paddingVertical: 12
  },
  tabButtonActive: {
    backgroundColor: "#111111",
    borderColor: "#111111"
  },
  tabText: {
    color: "#4b4742",
    fontSize: 15,
    fontWeight: "900"
  },
  tabTextActive: {
    color: "#ffffff"
  },
  modalSafe: {
    flex: 1,
    backgroundColor: "#f7f4ef"
  },
  modalContainer: {
    flex: 1
  },
  modalHeader: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 16
  },
  modalTitle: {
    color: "#111111",
    fontSize: 25,
    fontWeight: "900"
  },
  modalSubtitle: {
    color: "#68625a",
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
    color: "#111111",
    fontSize: 34,
    lineHeight: 36
  },
  form: {
    paddingBottom: 24,
    paddingHorizontal: 20
  },
  label: {
    color: "#26231f",
    fontSize: 14,
    fontWeight: "900",
    marginBottom: 8,
    marginTop: 16
  },
  segmented: {
    backgroundColor: "#e8e2da",
    borderRadius: 8,
    flexDirection: "row",
    padding: 3
  },
  segment: {
    alignItems: "center",
    borderRadius: 6,
    flex: 1,
    paddingVertical: 10
  },
  segmentActive: {
    backgroundColor: "#111111"
  },
  segmentText: {
    color: "#5c564f",
    fontSize: 13,
    fontWeight: "900"
  },
  segmentTextActive: {
    color: "#ffffff"
  },
  input: {
    backgroundColor: "#ffffff",
    borderColor: "#cfc8be",
    borderRadius: 8,
    borderWidth: 1,
    color: "#111111",
    fontSize: 15,
    fontWeight: "700",
    minHeight: 48,
    paddingHorizontal: 13
  },
  textArea: {
    minHeight: 140,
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
    borderColor: "#1b1b1b",
    borderRadius: 8,
    borderWidth: 1,
    flex: 1,
    paddingVertical: 13
  },
  secondaryButtonText: {
    color: "#111111",
    fontSize: 14,
    fontWeight: "900"
  },
  photoPreviewWrap: {
    marginTop: 16
  },
  photoPreview: {
    aspectRatio: 1.3,
    borderRadius: 8,
    width: "100%"
  },
  removeImageButton: {
    alignItems: "center",
    marginTop: 8,
    paddingVertical: 10
  },
  removeImageText: {
    color: "#b3261e",
    fontSize: 14,
    fontWeight: "900"
  },
  modalActions: {
    borderTopColor: "#ddd7cf",
    borderTopWidth: 1,
    flexDirection: "row",
    gap: 10,
    padding: 16
  },
  primaryButton: {
    alignItems: "center",
    backgroundColor: "#111111",
    borderRadius: 8,
    flex: 1,
    justifyContent: "center",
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
    borderColor: "#b3261e",
    borderRadius: 8,
    borderWidth: 1,
    flex: 1,
    justifyContent: "center",
    minHeight: 50
  },
  deleteButtonText: {
    color: "#b3261e",
    fontSize: 15,
    fontWeight: "900"
  },
  rmContent: {
    paddingBottom: 28
  },
  pageTitle: {
    color: "#111111",
    fontSize: 34,
    fontWeight: "900"
  },
  pageSubtitle: {
    color: "#68625a",
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 20,
    marginTop: 5
  },
  exerciseRow: {
    gap: 8,
    paddingVertical: 18
  },
  exerciseChip: {
    backgroundColor: "#ffffff",
    borderColor: "#cfc8be",
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11
  },
  exerciseChipActive: {
    backgroundColor: "#111111",
    borderColor: "#111111"
  },
  exerciseChipText: {
    color: "#4b4742",
    fontSize: 13,
    fontWeight: "900"
  },
  exerciseChipTextActive: {
    color: "#ffffff"
  },
  rmPanel: {
    backgroundColor: "#ffffff",
    borderColor: "#1b1b1b",
    borderRadius: 8,
    borderWidth: 1,
    padding: 16
  },
  rmExercise: {
    color: "#4b4742",
    fontSize: 15,
    fontWeight: "900"
  },
  rmLatest: {
    color: "#111111",
    fontSize: 42,
    fontWeight: "900",
    marginTop: 6
  },
  rmDelta: {
    color: "#68625a",
    fontSize: 13,
    fontWeight: "800",
    marginBottom: 14,
    marginTop: 2
  },
  inputRow: {
    flexDirection: "row",
    gap: 10
  },
  flexInput: {
    flex: 1
  },
  dateInput: {
    width: 134
  },
  addExerciseBox: {
    marginTop: 18
  },
  compactButton: {
    alignItems: "center",
    backgroundColor: "#111111",
    borderRadius: 8,
    justifyContent: "center",
    minHeight: 48,
    paddingHorizontal: 18
  },
  compactButtonText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "900"
  },
  sectionTitle: {
    color: "#111111",
    fontSize: 20,
    fontWeight: "900",
    marginBottom: 10,
    marginTop: 22
  },
  emptyText: {
    color: "#68625a",
    fontSize: 14,
    fontWeight: "700"
  },
  historyRow: {
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderColor: "#ddd7cf",
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 8,
    paddingHorizontal: 14,
    paddingVertical: 13
  },
  historyDate: {
    color: "#4b4742",
    fontSize: 14,
    fontWeight: "800"
  },
  historyWeight: {
    color: "#111111",
    fontSize: 16,
    fontWeight: "900"
  }
});
