package dev.hybridai.kcaledge.data

import android.content.Context
import com.google.firebase.Firebase
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.auth
import com.google.firebase.firestore.ListenerRegistration
import com.google.firebase.firestore.Query
import com.google.firebase.firestore.firestore
import com.google.firebase.remoteconfig.remoteConfig
import com.google.firebase.remoteconfig.remoteConfigSettings
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.tasks.await
import org.json.JSONArray
import org.json.JSONObject

class FirestoreSyncRepository(private val context: Context) {

    companion object {
        const val FIRESTORE_SAFE_LIMIT = 30L
        private const val PREFS_NAME = "kcaledge_sync_cache"
        private const val KEY_DIARY = "diary_json"
        private const val KEY_FRIDGE = "fridge_json"
        private const val KEY_ROOM = "sync_room_code"
        private const val KEY_AI_RECIPES = "ai_recipes_json"
        private const val KEY_SAVED_RECIPES = "saved_recipes_json"
        private const val KEY_THEME_MODE = "theme_mode"
    }

    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    val isFirebaseLiveConfigured: Boolean by lazy {
        runCatching {
            val opts = FirebaseApp.getInstance().options
            opts.apiKey.isNotBlank() &&
                !opts.apiKey.startsWith("AIzaSyDemoPlaceHolder") &&
                opts.projectId != "kcaledge-ai-demo"
        }.getOrDefault(false)
    }

    private val _uid = MutableStateFlow("guest-android-edge")
    val uid: StateFlow<String> = _uid.asStateFlow()

    private val _syncRoomCode = MutableStateFlow(prefs.getString(KEY_ROOM, "") ?: "")
    val syncRoomCode: StateFlow<String> = _syncRoomCode.asStateFlow()

    private val _diaryEntries = MutableStateFlow<List<DiaryEntry>>(loadLocalDiary())
    val diaryEntries: StateFlow<List<DiaryEntry>> = _diaryEntries.asStateFlow()

    private val _fridgeItems = MutableStateFlow<List<FridgeItem>>(loadLocalFridge())
    val fridgeItems: StateFlow<List<FridgeItem>> = _fridgeItems.asStateFlow()

    private val _isCloudSynced = MutableStateFlow(false)
    val isCloudSynced: StateFlow<Boolean> = _isCloudSynced.asStateFlow()

    private val _remoteConfigSynced = MutableStateFlow(false)
    val remoteConfigSynced: StateFlow<Boolean> = _remoteConfigSynced.asStateFlow()

    private var diaryListener: ListenerRegistration? = null
    private var fridgeListener: ListenerRegistration? = null

    suspend fun initializeSession(): Pair<InferenceModeSetting, Int> {
        var defaultMode = InferenceModeSetting.PREFER_ON_DEVICE
        var defaultGoal = 2150

        if (!isFirebaseLiveConfigured) {
            startLocalListeners()
            return defaultMode to defaultGoal
        }

        // Anonymous Guest Login for zero-friction evaluation
        runCatching {
            val auth = Firebase.auth
            val currentUser = auth.currentUser ?: auth.signInAnonymously().await().user
            if (currentUser != null) {
                _uid.value = currentUser.uid
            }
        }

        // Remote Config for inference routing & calorie target
        runCatching {
            val rc = Firebase.remoteConfig
            rc.setConfigSettingsAsync(remoteConfigSettings { minimumFetchIntervalInSeconds = 60L }).await()
            rc.setDefaultsAsync(
                mapOf(
                    "ai_inference_mode" to "PREFER_ON_DEVICE",
                    "daily_calorie_goal" to 2150L
                )
            ).await()
            rc.fetchAndActivate().await()
            val modeStr = rc.getString("ai_inference_mode")
            defaultMode = InferenceModeSetting.entries.firstOrNull { it.wireValue == modeStr }
                ?: InferenceModeSetting.PREFER_ON_DEVICE
            val goalVal = rc.getLong("daily_calorie_goal").toInt()
            if (goalVal in 1000..6000) defaultGoal = goalVal
            _remoteConfigSynced.value = true
        }

        attachFirestoreListeners()
        return defaultMode to defaultGoal
    }

    fun updateSyncRoomCode(rawCode: String) {
        val cleaned = rawCode.trim().uppercase()
        val formatted = when {
            cleaned.isEmpty() -> ""
            cleaned.startsWith("KCAL-") -> cleaned
            else -> "KCAL-${cleaned.replace(Regex("[^A-Z0-9]"), "").take(8)}"
        }
        prefs.edit().putString(KEY_ROOM, formatted).apply()
        _syncRoomCode.value = formatted
        if (isFirebaseLiveConfigured) {
            attachFirestoreListeners()
        }
    }

    private fun startLocalListeners() {
        _diaryEntries.value = loadLocalDiary()
        _fridgeItems.value = loadLocalFridge()
        _isCloudSynced.value = false
    }

    private fun attachFirestoreListeners() {
        diaryListener?.remove()
        fridgeListener?.remove()

        val db = Firebase.firestore
        val room = _syncRoomCode.value
        val useRoom = room.matches(Regex("^KCAL-[A-Z0-9]{6,12}$"))
        val rootCollection = if (useRoom) "syncRooms" else "users"
        val ownerId = if (useRoom) room else _uid.value

        diaryListener = db.collection(rootCollection)
            .document(ownerId)
            .collection("diaryEntries")
            .orderBy("createdAt", Query.Direction.DESCENDING)
            .limit(FIRESTORE_SAFE_LIMIT)
            .addSnapshotListener { snapshot, error ->
                if (error != null || snapshot == null) {
                    _isCloudSynced.value = false
                    return@addSnapshotListener
                }
                val seenKeys = mutableSetOf<String>()
                val parsed = snapshot.documents.mapNotNull { doc ->
                    runCatching {
                        val entry = DiaryEntry(
                            id = doc.id,
                            name = doc.getString("name") ?: return@runCatching null,
                            mealType = MealType.fromWire(doc.getString("mealType")),
                            grams = (doc.getLong("grams") ?: doc.getDouble("grams")?.toLong() ?: 100L).toInt(),
                            calories = (doc.getLong("calories") ?: doc.getDouble("calories")?.toLong() ?: 0L).toInt(),
                            protein = doc.getDouble("protein") ?: 0.0,
                            fat = doc.getDouble("fat") ?: 0.0,
                            carbs = doc.getDouble("carbs") ?: 0.0,
                            source = ExecutionSource.fromWire(doc.getString("source")),
                            latencyMs = doc.getLong("latencyMs") ?: 0L,
                            createdAt = doc.getLong("createdAt") ?: System.currentTimeMillis()
                        )
                        val dedupKey = "${normalizeName(entry.name)}|${entry.mealType.wireValue}|${entry.grams}|${entry.calories}"
                        if (!seenKeys.add(dedupKey)) {
                            doc.reference.delete()
                            return@runCatching null
                        }
                        entry
                    }.getOrNull()
                }
                _diaryEntries.value = parsed
                saveLocalDiary(parsed)
                _isCloudSynced.value = true
            }

        fridgeListener = db.collection(rootCollection)
            .document(ownerId)
            .collection("fridgeItems")
            .orderBy("createdAt", Query.Direction.DESCENDING)
            .limit(FIRESTORE_SAFE_LIMIT)
            .addSnapshotListener { snapshot, error ->
                if (error != null || snapshot == null) return@addSnapshotListener
                val seenNames = mutableSetOf<String>()
                val parsed = snapshot.documents.mapNotNull { doc ->
                    runCatching {
                        val item = FridgeItem(
                            id = doc.id,
                            name = doc.getString("name") ?: return@runCatching null,
                            category = doc.getString("category") ?: "Produce",
                            grams = (doc.getLong("grams") ?: doc.getDouble("grams")?.toLong() ?: 200L).toInt(),
                            estimatedDaysLeft = (doc.getLong("estimatedDaysLeft") ?: 4L).toInt(),
                            source = ExecutionSource.fromWire(doc.getString("source")),
                            createdAt = doc.getLong("createdAt") ?: System.currentTimeMillis()
                        )
                        val normalized = normalizeName(item.name)
                        if (!seenNames.add(normalized)) {
                            doc.reference.delete()
                            return@runCatching null
                        }
                        item
                    }.getOrNull()
                }
                _fridgeItems.value = parsed
                saveLocalFridge(parsed)
                _isCloudSynced.value = true
            }
    }

    suspend fun addDiaryEntry(entry: DiaryEntry) {
        val updated = (listOf(entry) + _diaryEntries.value).take(FIRESTORE_SAFE_LIMIT.toInt())
        _diaryEntries.value = updated
        saveLocalDiary(updated)

        if (!isFirebaseLiveConfigured) return

        runCatching {
            val (root, owner) = activePath()
            Firebase.firestore.collection(root).document(owner).collection("diaryEntries")
                .add(entryToMap(entry)).await()
        }
    }

    suspend fun deleteDiaryEntry(entryId: String) {
        val updated = _diaryEntries.value.filterNot { it.id == entryId }
        _diaryEntries.value = updated
        saveLocalDiary(updated)

        if (!isFirebaseLiveConfigured || entryId.startsWith("local-")) return

        runCatching {
            val (root, owner) = activePath()
            Firebase.firestore.collection(root).document(owner).collection("diaryEntries")
                .document(entryId).delete().await()
        }
    }

    suspend fun addFridgeItem(item: FridgeItem) {
        val docId = fridgeDocIdForName(item.name)
        val normalized = normalizeName(item.name)
        val resolvedItem = item.copy(id = if (isFirebaseLiveConfigured) docId else "local-$docId")
        val filtered = _fridgeItems.value.filterNot { normalizeName(it.name) == normalized }
        val updated = (listOf(resolvedItem) + filtered).take(FIRESTORE_SAFE_LIMIT.toInt())
        _fridgeItems.value = updated
        saveLocalFridge(updated)

        if (!isFirebaseLiveConfigured) return

        runCatching {
            val (root, owner) = activePath()
            Firebase.firestore.collection(root).document(owner).collection("fridgeItems")
                .document(docId).set(fridgeToMap(resolvedItem)).await()
        }
    }

    suspend fun deleteFridgeItem(itemId: String) {
        val updated = _fridgeItems.value.filterNot { it.id == itemId }
        _fridgeItems.value = updated
        saveLocalFridge(updated)

        if (!isFirebaseLiveConfigured || itemId.startsWith("local-")) return

        runCatching {
            val (root, owner) = activePath()
            Firebase.firestore.collection(root).document(owner).collection("fridgeItems")
                .document(itemId).delete().await()
        }
    }

    suspend fun updateFridgeItemGrams(itemId: String, newGrams: Int) {
        val safeGrams = newGrams.coerceAtLeast(10)
        val updated = _fridgeItems.value.map {
            if (it.id == itemId) it.copy(grams = safeGrams) else it
        }
        _fridgeItems.value = updated
        saveLocalFridge(updated)

        if (!isFirebaseLiveConfigured || itemId.startsWith("local-")) return

        runCatching {
            val (root, owner) = activePath()
            Firebase.firestore.collection(root).document(owner).collection("fridgeItems")
                .document(itemId).update("grams", safeGrams).await()
        }
    }

    fun loadLastAiRecipes(): List<RecipeSuggestion> = loadRecipesFromKey(KEY_AI_RECIPES)

    fun saveLastAiRecipes(recipes: List<RecipeSuggestion>) = saveRecipesToKey(KEY_AI_RECIPES, recipes)

    fun loadSavedRecipes(): List<RecipeSuggestion> = loadRecipesFromKey(KEY_SAVED_RECIPES)

    fun saveSavedRecipes(recipes: List<RecipeSuggestion>) = saveRecipesToKey(KEY_SAVED_RECIPES, recipes)

    fun loadThemeMode(): ThemeModeSetting {
        val raw = prefs.getString(KEY_THEME_MODE, ThemeModeSetting.SYSTEM.wireValue)
        return ThemeModeSetting.entries.firstOrNull { it.wireValue == raw } ?: ThemeModeSetting.SYSTEM
    }

    fun saveThemeMode(mode: ThemeModeSetting) {
        prefs.edit().putString(KEY_THEME_MODE, mode.wireValue).apply()
    }

    private fun saveRecipesToKey(key: String, list: List<RecipeSuggestion>) {
        val arr = JSONArray()
        list.take(20).forEach { r ->
            arr.put(
                JSONObject().apply {
                    put("id", r.id)
                    put("title", r.title)
                    put("prepMinutes", r.prepMinutes)
                    put("calories", r.calories)
                    put("protein", r.protein)
                    put("fat", r.fat)
                    put("carbs", r.carbs)
                    put("ingredientsUsed", JSONArray(r.ingredientsUsed))
                    put("steps", JSONArray(r.steps))
                    put("note", r.note)
                }
            )
        }
        prefs.edit().putString(key, arr.toString()).apply()
    }

    private fun loadRecipesFromKey(key: String): List<RecipeSuggestion> {
        return runCatching {
            val raw = prefs.getString(key, null) ?: return emptyList()
            val arr = JSONArray(raw)
            buildList(arr.length()) {
                for (i in 0 until arr.length()) {
                    val o = arr.getJSONObject(i)
                    val ingArr = o.optJSONArray("ingredientsUsed")
                    val stepArr = o.optJSONArray("steps")
                    add(
                        RecipeSuggestion(
                            id = o.optString("id", "rec-$i"),
                            title = o.optString("title", "Recipe"),
                            prepMinutes = o.optInt("prepMinutes", 15),
                            calories = o.optInt("calories", 400),
                            protein = o.optInt("protein", 30),
                            fat = o.optInt("fat", 14),
                            carbs = o.optInt("carbs", 35),
                            ingredientsUsed = buildList {
                                if (ingArr != null) {
                                    for (j in 0 until ingArr.length()) add(ingArr.getString(j))
                                }
                            },
                            steps = buildList {
                                if (stepArr != null) {
                                    for (j in 0 until stepArr.length()) add(stepArr.getString(j))
                                }
                            },
                            note = o.optString("note", "")
                        )
                    )
                }
            }
        }.getOrDefault(emptyList())
    }

    suspend fun seedDemoDay(diarySeed: List<DiaryEntry>, fridgeSeed: List<FridgeItem>) {
        val resolvedDiary = diarySeed.mapIndexed { idx, entry ->
            entry.copy(id = "demo-diary-$idx")
        }
        val resolvedFridge = fridgeSeed.map { item ->
            item.copy(id = fridgeDocIdForName(item.name))
        }
        _diaryEntries.value = resolvedDiary
        _fridgeItems.value = resolvedFridge
        saveLocalDiary(resolvedDiary)
        saveLocalFridge(resolvedFridge)

        if (!isFirebaseLiveConfigured) return

        runCatching {
            val db = Firebase.firestore
            val (root, owner) = activePath()
            val batch = db.batch()
            resolvedDiary.forEach { entry ->
                val ref = db.collection(root).document(owner).collection("diaryEntries").document(entry.id)
                batch.set(ref, entryToMap(entry))
            }
            resolvedFridge.forEach { item ->
                val ref = db.collection(root).document(owner).collection("fridgeItems").document(item.id)
                batch.set(ref, fridgeToMap(item))
            }
            batch.commit().await()
        }
    }

    private fun normalizeName(name: String): String = name.trim().lowercase()

    private fun fridgeDocIdForName(name: String): String {
        val slug = normalizeName(name)
            .replace(Regex("[^a-z0-9\\u0400-\\u04ff]+"), "-")
            .replace(Regex("^-+|-+$"), "")
            .take(48)
        return "item-${slug.ifEmpty { "unknown" }}"
    }

    private fun activePath(): Pair<String, String> {
        val room = _syncRoomCode.value
        return if (room.matches(Regex("^KCAL-[A-Z0-9]{6,12}$"))) {
            "syncRooms" to room
        } else {
            "users" to _uid.value
        }
    }

    private fun entryToMap(e: DiaryEntry): Map<String, Any> = mapOf(
        "name" to e.name.take(120),
        "mealType" to e.mealType.wireValue,
        "grams" to e.grams,
        "calories" to e.calories,
        "protein" to e.protein,
        "fat" to e.fat,
        "carbs" to e.carbs,
        "source" to e.source.wireValue,
        "latencyMs" to e.latencyMs,
        "createdAt" to e.createdAt
    )

    private fun fridgeToMap(f: FridgeItem): Map<String, Any> = mapOf(
        "name" to f.name.take(120),
        "category" to f.category.take(40),
        "grams" to f.grams,
        "estimatedDaysLeft" to f.estimatedDaysLeft,
        "source" to f.source.wireValue,
        "createdAt" to f.createdAt
    )

    private fun saveLocalDiary(list: List<DiaryEntry>) {
        val arr = JSONArray()
        list.take(FIRESTORE_SAFE_LIMIT.toInt()).forEach { e ->
            arr.put(
                JSONObject().apply {
                    put("id", e.id)
                    put("name", e.name)
                    put("mealType", e.mealType.wireValue)
                    put("grams", e.grams)
                    put("calories", e.calories)
                    put("protein", e.protein)
                    put("fat", e.fat)
                    put("carbs", e.carbs)
                    put("source", e.source.wireValue)
                    put("latencyMs", e.latencyMs)
                    put("createdAt", e.createdAt)
                }
            )
        }
        prefs.edit().putString(KEY_DIARY, arr.toString()).apply()
    }

    private fun loadLocalDiary(): List<DiaryEntry> {
        return runCatching {
            val raw = prefs.getString(KEY_DIARY, null) ?: return emptyList()
            val arr = JSONArray(raw)
            buildList(arr.length()) {
                for (i in 0 until arr.length()) {
                    val o = arr.getJSONObject(i)
                    add(
                        DiaryEntry(
                            id = o.getString("id"),
                            name = o.getString("name"),
                            mealType = MealType.fromWire(o.optString("mealType")),
                            grams = o.optInt("grams", 100),
                            calories = o.optInt("calories", 0),
                            protein = o.optDouble("protein", 0.0),
                            fat = o.optDouble("fat", 0.0),
                            carbs = o.optDouble("carbs", 0.0),
                            source = ExecutionSource.fromWire(o.optString("source")),
                            latencyMs = o.optLong("latencyMs", 0L),
                            createdAt = o.optLong("createdAt", System.currentTimeMillis())
                        )
                    )
                }
            }
        }.getOrDefault(emptyList())
    }

    private fun saveLocalFridge(list: List<FridgeItem>) {
        val arr = JSONArray()
        list.take(FIRESTORE_SAFE_LIMIT.toInt()).forEach { f ->
            arr.put(
                JSONObject().apply {
                    put("id", f.id)
                    put("name", f.name)
                    put("category", f.category)
                    put("grams", f.grams)
                    put("estimatedDaysLeft", f.estimatedDaysLeft)
                    put("source", f.source.wireValue)
                    put("createdAt", f.createdAt)
                }
            )
        }
        prefs.edit().putString(KEY_FRIDGE, arr.toString()).apply()
    }

    private fun loadLocalFridge(): List<FridgeItem> {
        return runCatching {
            val raw = prefs.getString(KEY_FRIDGE, null) ?: return emptyList()
            val arr = JSONArray(raw)
            buildList(arr.length()) {
                for (i in 0 until arr.length()) {
                    val o = arr.getJSONObject(i)
                    add(
                        FridgeItem(
                            id = o.getString("id"),
                            name = o.getString("name"),
                            category = o.optString("category", "Produce"),
                            grams = o.optInt("grams", 200),
                            estimatedDaysLeft = o.optInt("estimatedDaysLeft", 4),
                            source = ExecutionSource.fromWire(o.optString("source")),
                            createdAt = o.optLong("createdAt", System.currentTimeMillis())
                        )
                    )
                }
            }
        }.getOrDefault(emptyList())
    }
}
