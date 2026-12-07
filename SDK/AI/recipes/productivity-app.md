# Productivity app

Use for a notes, task, form or settings style application: lists, search, editing, undo and autosave. The default build is Lua with NXUI; the native C++ ImGui frame layer is the alternative when the app needs native processing (last section).

## Runtime choice

Lua with `nxui.*` is the normal choice (24 MB at 60 fps): it draws through the OS renderer, so fonts, themes, text scale, touch, keyboard and controller focus come from the OS. Pick another runtime only for a reason:

- Python 3 (`"runtime": "python3"`, 48 MB) when the app depends on the Python standard library. The widgets and the structure below are the same.
- JavaScript (32 MB) when HTTP or live data is central: see [networked-app](networked-app.md).
- Native C++ with the Dear ImGui frame layer when the work is heavy native code or an existing C/C++ library (section "Native alternative").

## Create

Run script commands from `<repo>`, the folder that contains `SDK/`. `<project>` is an absolute path that does not exist yet.

```text
python SDK/Tools/nxv/nxv.py create tasks --profile utility --runtime lua --dir <project>
```

`create` writes a stock template (`app.json`, `main.lua`, `icon.png`, `lang/*.json`). Replace `app.json`, `main.lua` and the eight `lang/*.json` files with the ones below, keep `icon.png` only as a placeholder (Store icons need product artwork). Golden for the stock shape: `SDK/AI/golden/script-utility/`.

## Manifest

`app.json`:

```json
{
  "id": "com.example.tasks",
  "name": "Tasks",
  "version": "1.0.0",
  "build": 1,
  "type": "app",
  "runtime": "lua",
  "minSdk": "2.0",
  "targetSdk": "2.0",
  "targetNative": "2.0",
  "dataSchema": 1,
  "uiApi": 2,
  "uiTheme": 2,
  "perfBudget": {
    "maxRamMb": 24,
    "targetFps": 60,
    "profile": "utility"
  },
  "author": "Your Name",
  "description": "A fast task list with search, undo and autosave.",
  "window": {
    "width": 920,
    "height": 580,
    "minWidth": 480,
    "minHeight": 320,
    "resizable": true
  },
  "gamepad": false,
  "permissions": [],
  "main": "main.lua",
  "category": "productivity",
  "icon": "icon.png"
}
```

- `permissions` is empty: tasks live in the app's own data folder (`tasks.json`) and `store`. `ui.saveFile` needs no permission because the user picks the file. Declare only what the code uses.
- `dataSchema` is the version of your saved file. Raise it when the file format changes; an update copies the user's data first.
- `window.minWidth/minHeight` set the smallest layout you promise to support (480 x 320 here). Test at that size.
- `gamepad` stays `false`. In that mode the controller drives the OS cursor, A is a click, X is a right click and the D-pad sends arrow keys, so NXUI focus works without app code. With `true` the controller goes to the app only (see "Controller" below).
- `minSdk`/`targetSdk` are what `create` wrote for NXUI apps. Raise `minSdk` only when you use a newer SDK feature (this app needs idle frames, SDK 1.16).
- Add `"fileTypes"`, `"shareTargets"` or `"permissions"` entries only together with the code that handles them.

## main.lua

Complete app: tabs (Active, Done, Settings), search, virtual list, editor, inline confirmation, undo (20 steps), autosave, context menu, quick search, export, shortcuts table, idle frames and all lifecycle callbacks.

```lua
-- Tasks: a productivity app built with NXUI (Lua). Every call used here is listed in SDK.md (sections 2-8, 4a).
local app = {}

local FILE = "tasks.json"          -- relative path: the app's private data folder
local MAX_UNDO = 20
local MAX_TITLE, MAX_NOTE, MAX_QUERY = 120, 300, 80   -- characters; nxui.textfield holds 511 bytes
local LIST_CHROME = 232            -- window height the list does not own (padding, header, tabs, toolbar, footer)
local ACTION_H = 52                -- height of one contextual action row
local STACK_W = 560                -- below this width the action buttons use two rows
local SAVE_DELAY = 1.0             -- seconds between the last edit and the write
local IDLE_AFTER = 2.0             -- seconds without input before update() lets the app idle

-- state ---------------------------------------------------------------------------------------------------------
local data = {v = 1, nextId = 1, tasks = {}}
local undo = {}                                  -- JSON snapshots of data.tasks
local view, rows, openN, doneN = {}, {}, 0, 0    -- visible tasks, their list strings, counters
local viewDirty, dirty, saveAt = true, false, nil
local tab, sort, query = 0, 0, ""                -- tab 0 active, 1 done, 2 settings; sort 0 newest, 1 priority, 2 title
local selId, editId, editUndone = nil, nil, false
local composing, composeText, composeError = false, "", false
local confirm = nil                              -- {kind = "delete", id = n} or {kind = "clear"}
local loadFailed = false
local status = {key = "saved"}                   -- footer line: TR(key, arg); bad = true shows it as an error
local exportState = nil
local settingsScroll, pending, lastActive = 0, nil, 0
local T, tokenDark, ROW_H = nxui.tokens(), nil, 48
local tabLabels, priLabels, sortLabels, keyCols, keyRows

local BOX = {[false] = "[ ] ", [true] = "[x] "}
local MARK = {[0] = "", [1] = "", [2] = "(!) "}

-- helpers -------------------------------------------------------------------------------------------------------
local function touch() lastActive = sys.time() end

local function trim(s) return (tostring(s or ""):match("^%s*(.-)%s*$")) end

local function clip(s, n)                        -- at most n characters, never cuts inside a UTF-8 sequence
    s = tostring(s or "")
    local len = utf8.len(s)
    if not len then return s:sub(1, n) end
    if len <= n then return s end
    return s:sub(1, utf8.offset(s, n + 1) - 1)
end

local function refreshTokens()                   -- re-read the OS look when light/dark changes
    if tokenDark ~= theme.dark then
        T = nxui.tokens()
        ROW_H = math.max(44, T.controlRegular + T.space2 * 2)   -- list rows stay at least 44 px
        tokenDark = theme.dark
    end
end

local function buildLabels()                     -- rebuilt on load and on language change, not every frame
    tabLabels = {TR("tab_active"), TR("tab_done"), TR("tab_settings")}
    priLabels = {TR("pri_low"), TR("pri_normal"), TR("pri_high")}
    sortLabels = {TR("sort_new"), TR("sort_pri"), TR("sort_title")}
    keyCols = {TR("col_keys"), TR("col_action")}
    keyRows = {{"Ctrl+N", TR("new")}, {"Ctrl+Z", TR("undo")}, {"Ctrl+D", TR("delete")}, {"Esc", TR("sc_close")}}
end

local function setStatus(key, arg, bad) status = {key = key, arg = arg, bad = bad} end

local function findTask(id)
    for i, t in ipairs(data.tasks) do
        if t.id == id then return t, i end
    end
end

local function selected() return selId and (findTask(selId)) or nil end

-- persistence: autosave after a short delay, and on suspend, autosave, focus loss and close ----------------------
local function loadData()
    if not fs.exists(FILE) then return true end
    local text = fs.read(FILE)
    local parsed = text and json.decode(text)
    if type(parsed) ~= "table" or type(parsed.tasks) ~= "table" then return false end
    for _, t in ipairs(parsed.tasks) do
        t.id = math.floor(tonumber(t.id) or 0)
        t.title, t.note = tostring(t.title or ""), tostring(t.note or "")
        t.pri = math.max(0, math.min(2, math.floor(tonumber(t.pri) or 1)))
        t.done = t.done == true
    end
    parsed.nextId = math.floor(tonumber(parsed.nextId) or (#parsed.tasks + 1))
    data = parsed
    return true
end

local function saveNow()
    if not dirty or loadFailed then return end   -- never overwrite a file that could not be read
    if fs.write(FILE, json.encode(data)) then
        dirty, saveAt = false, nil
        setStatus("saved")
    else
        saveAt = sys.time() + 5                  -- retry later; the footer shows the error meanwhile
        setStatus("save_fail", FILE, true)
    end
end

local function mutate()
    dirty, viewDirty = true, true
    saveAt = sys.time() + SAVE_DELAY
    setStatus("saving")
    touch()
end

-- undo ----------------------------------------------------------------------------------------------------------
local function pushUndo()
    undo[#undo + 1] = json.encode(data.tasks)
    if #undo > MAX_UNDO then table.remove(undo, 1) end
end

local function doUndo()
    local snap = table.remove(undo)
    local tasks = snap and json.decode(snap)
    if type(tasks) ~= "table" then return end
    data.tasks = tasks
    if selId and not findTask(selId) then selId = nil end
    if editId and not findTask(editId) then editId = nil end
    mutate()
end

-- model operations ----------------------------------------------------------------------------------------------
local function addTask(title)
    pushUndo()
    local t = {id = data.nextId, title = clip(title, MAX_TITLE), note = "", pri = 1, done = false, created = sys.epoch()}
    data.nextId = data.nextId + 1
    data.tasks[#data.tasks + 1] = t
    selId = t.id
    mutate()
end

local function toggleDone(t)
    pushUndo()
    t.done = not t.done
    t.doneAt = t.done and sys.epoch() or nil
    mutate()
end

local function deleteTask(id)
    local _, i = findTask(id)
    if not i then return end
    pushUndo()
    table.remove(data.tasks, i)
    if selId == id then selId = nil end
    if editId == id then editId, editUndone = nil, false end
    mutate()
end

local function clearDone()
    pushUndo()
    local keep = {}
    for _, t in ipairs(data.tasks) do
        if not t.done then keep[#keep + 1] = t end
    end
    data.tasks = keep
    selId = nil
    mutate()
end

local function before(a, b)                      -- sort order; ties fall back to newest first
    if sort == 1 and a.pri ~= b.pri then return a.pri > b.pri end
    if sort == 2 then
        local x, y = a.title:lower(), b.title:lower()
        if x ~= y then return x < y end
    end
    return a.id > b.id
end

local function rebuildView()
    view, rows, openN, doneN = {}, {}, 0, 0
    local q = query:lower()
    for _, t in ipairs(data.tasks) do
        if t.done then doneN = doneN + 1 else openN = openN + 1 end
        local inTab = (tab == 0) ~= t.done       -- tab 0 lists open tasks, tab 1 lists done tasks
        if inTab and (q == "" or t.title:lower():find(q, 1, true) or t.note:lower():find(q, 1, true)) then
            view[#view + 1] = t
        end
    end
    table.sort(view, before)
    local seen = false
    for i, t in ipairs(view) do
        local note = t.note ~= "" and ("  -  " .. clip(t.note, 40)) or ""
        rows[i] = BOX[t.done] .. MARK[t.pri] .. t.title .. note
        if t.id == selId then seen = true end
    end
    if not seen then selId = nil end
    viewDirty = false
end

-- screens -------------------------------------------------------------------------------------------------------
local function startCompose()
    tab = 0
    composing, composeText, composeError, editId = true, "", false, nil
end

local function openEditor(id)
    if findTask(id) then editId, editUndone, composing = id, false, false end
end

local function closeEditor()                     -- false while the title is empty: the editor stays open
    local t = editId and findTask(editId)
    if t and trim(t.title) == "" then return false end
    editId, editUndone, viewDirty = nil, false, true
    return true
end

local function exportText()                      -- loading state: the file dialog and the write run in the background
    exportState = {key = "exporting"}
    ui.saveFile(function(path)
        if not path then exportState = nil ui.requestFrame() return end   -- cancelled: not an error
        local lines = {}
        for _, t in ipairs(data.tasks) do
            lines[#lines + 1] = string.format("[%s] %s%s", t.done and "x" or " ", t.title, t.note ~= "" and (" - " .. t.note) or "")
        end
        if fs.write(path, table.concat(lines, "\n") .. "\n") then
            exportState = {key = "exported", arg = path}
        else
            exportState = {key = "export_fail", arg = path, bad = true}
        end
        ui.requestFrame()                        -- wake an idle app
    end, "tasks.txt", TR("export"))
end

local ACTIONS = {
    new = function() if not editId or closeEditor() then startCompose() end end,
    edit = function(id) openEditor(id) end,
    toggle = function(id) local t = findTask(id) if t then toggleDone(t) selId = nil end end,
    ask_delete = function(id) if findTask(id) then confirm = {kind = "delete", id = id} end end,
    ask_clear = function() if doneN > 0 then confirm = {kind = "clear"} end end,
    undo = doUndo,
    back = closeEditor,
    export = exportText,
    clear_search = function() query, viewDirty = "", true end,
    compose_yes = function()
        local title = trim(composeText)
        if title == "" then composeError = true return end
        composing, composeText, composeError = false, "", false
        addTask(title)
    end,
    compose_no = function() composing, composeError = false, false end,
    confirm_yes = function()
        local c = confirm
        confirm = nil
        if c and c.kind == "delete" then deleteTask(c.id) elseif c then clearDone() end
    end,
    confirm_no = function() confirm = nil end,
    retry = function() loadFailed = not loadData() viewDirty = true end,
    start_fresh = function()
        fs.copy(FILE, FILE .. ".bad")            -- keep the unreadable file for recovery
        data, loadFailed = {v = 1, nextId = 1, tasks = {}}, false
        mutate()
    end,
    escape = function()
        if confirm then confirm = nil
        elseif composing then composing = false
        elseif editId then closeEditor() end
    end,
}

local function act(name, arg) pending = {name, arg} end   -- buttons only record a click; it runs after endFrame

local function applyPending()
    local p = pending
    pending = nil
    if p then ACTIONS[p[1]](p[2]) touch() end
end

local function drawHeader()
    nxui.row("head", T.space2)
    nxui.label("title", TR("title"), "title")
    nxui.badge("count", TR("n_open", openN))
    nxui.rowEnd()
end

local function drawFooter()
    local s = tab == 2 and exportState or status
    if s then nxui.label("status", TR(s.key, s.arg or ""), s.bad and "body" or "caption") end
end

local function drawLoadFailed()
    nxui.card("load_failed")
    nxui.label("lf_h", TR("load_fail_h"), "headline")
    nxui.label("lf_b", TR("load_fail_b"), "body")
    nxui.row("lf_row", T.space2)
    if nxui.button("lf_retry", TR("retry"), "default") then act("retry") end
    if nxui.button("lf_fresh", TR("start_fresh"), "destructive") then act("start_fresh") end
    nxui.rowEnd()
    nxui.cardEnd()
end

local function drawConfirm()                     -- own sheet: nxui.dialog reports Cancel as an activation too
    local t = confirm.id and findTask(confirm.id)
    nxui.card("confirm")
    if confirm.kind == "delete" then
        nxui.label("cf_h", TR("confirm_delete_h"), "headline")
        nxui.label("cf_b", TR("confirm_delete_b", t and t.title or ""), "body")
    else
        nxui.label("cf_h", TR("confirm_clear_h"), "headline")
        nxui.label("cf_b", TR("confirm_clear_b", doneN), "body")
    end
    nxui.row("cf_row", T.space2)
    local no = nxui.button("cf_no", TR("cancel"), "default")      -- the safe choice comes first
    local yes = nxui.button("cf_yes", confirm.kind == "delete" and TR("delete") or TR("clear_done"), "destructive")
    nxui.rowEnd()
    nxui.cardEnd()
    if yes then act("confirm_yes") elseif no then act("confirm_no") end
end

local function drawCompose()
    nxui.card("compose")
    nxui.label("cp_h", TR("new"), "headline")
    composeText = clip((nxui.textfield("cp_field", composeText, TR("compose_ph"))), MAX_TITLE)
    if composeError and trim(composeText) == "" then nxui.label("cp_err", TR("err_title"), "body") end
    nxui.row("cp_row", T.space2)
    local no = nxui.button("cp_no", TR("cancel"), "default")
    local yes = nxui.button("cp_yes", TR("add"), "primary")
    nxui.rowEnd()
    nxui.cardEnd()
    if yes then act("compose_yes") elseif no then act("compose_no") end
end

local function drawEmpty()
    nxui.card("empty")
    if query ~= "" then
        nxui.label("em_h", TR("empty_search_h"), "headline")
        nxui.label("em_b", TR("empty_search_b", query), "body")
        if nxui.button("em_clear", TR("clear_search"), "default") then act("clear_search") end
    elseif tab == 0 then
        nxui.label("em_h", TR("empty_active_h"), "headline")
        nxui.label("em_b", TR("empty_active_b"), "body")
        if nxui.button("em_new", TR("new"), "primary") then act("new") end
    else
        nxui.label("em_h", TR("empty_done_h"), "headline")
        nxui.label("em_b", TR("empty_done_b"), "body")
    end
    nxui.cardEnd()
end

local function drawActions(sel, narrow)          -- returns how many rows it used
    local hasUndo = #undo > 0
    local used = 0
    if sel then
        used = 1
        nxui.row("act", T.space2)
        if nxui.button("act_edit", TR("edit"), "default") then act("edit", sel.id) end
        if nxui.button("act_done", sel.done and TR("mark_open") or TR("mark_done"), "default") then act("toggle", sel.id) end
        if nxui.button("act_del", TR("delete"), "destructive") then act("ask_delete", sel.id) end
        if hasUndo and not narrow and nxui.button("act_undo", TR("undo"), "plain") then act("undo") end
        nxui.rowEnd()
    end
    if hasUndo and (narrow or not sel) then
        used = used + 1
        nxui.row("act2", T.space2)
        if nxui.button("act_undo2", TR("undo"), "plain") then act("undo") end
        nxui.rowEnd()
    end
    return used
end

local function drawTasks(w, h)
    if composing then drawCompose() return end
    nxui.row("tool", T.space2)
    local q, changed = nxui.textfield("search", query, TR("search_ph"))
    if changed then query, viewDirty = clip(q, MAX_QUERY), true end
    local wantNew = tab == 0 and nxui.button("new", TR("new"), "primary")
    nxui.rowEnd()
    if wantNew then act("new") end
    local used = drawActions(selected(), w < STACK_W)
    if #view == 0 then
        drawEmpty()
    else
        local selRow = -1
        for i, t in ipairs(view) do
            if t.id == selId then selRow = i - 1 break end
        end
        local viewH = math.max(ROW_H * 3, h - LIST_CHROME - used * ACTION_H)
        local row, picked = nxui.virtuallist("list", rows, ROW_H, viewH, selRow)
        if picked then
            local t = view[row + 1]
            selId = t and t.id or nil
        end
    end
end

local function drawEditor()
    local t = findTask(editId)
    if not t then editId = nil return end
    nxui.row("ed_head", T.space2)
    if nxui.button("ed_back", TR("back"), "plain") then act("back") end
    nxui.label("ed_title", TR("edit_title"), "title")
    nxui.rowEnd()
    nxui.card("ed_card")
    nxui.label("ed_l1", TR("field_title"), "caption")
    local s, changed = nxui.textfield("ed_f1", t.title, TR("compose_ph"))
    if changed then
        if not editUndone then pushUndo() editUndone = true end   -- one undo step per editing session
        t.title = clip(s, MAX_TITLE)
        mutate()
    end
    if trim(t.title) == "" then nxui.label("ed_err", TR("err_title"), "body") end
    nxui.label("ed_l2", TR("field_note"), "caption")
    s, changed = nxui.textfield("ed_f2", t.note, TR("note_ph"))
    if changed then
        if not editUndone then pushUndo() editUndone = true end
        t.note = clip(s, MAX_NOTE)
        mutate()
    end
    nxui.label("ed_l3", TR("field_priority"), "caption")
    local p, pChanged = nxui.dropdown("ed_pri", priLabels, t.pri)
    if pChanged then
        if not editUndone then pushUndo() editUndone = true end
        t.pri = p
        mutate()
    end
    nxui.row("ed_done_row", T.space2)
    nxui.label("ed_l4", TR("field_done"), "body")
    local d, dChanged = nxui.toggle("ed_done", t.done)
    nxui.rowEnd()
    if dChanged then
        if not editUndone then pushUndo() editUndone = true end
        t.done = d
        t.doneAt = d and sys.epoch() or nil
        mutate()
    end
    nxui.cardEnd()
    nxui.row("ed_actions", T.space2)
    if nxui.button("ed_delete", TR("delete"), "destructive") then act("ask_delete", t.id) end
    if nxui.button("ed_close", TR("back"), "primary") then act("back") end
    nxui.rowEnd()
end

local function drawSettings(w, h)
    settingsScroll = nxui.scrollBegin("settings", w - 32, math.max(120, h - 150), settingsScroll)
    nxui.card("set_sort")
    nxui.label("set_sort_l", TR("sort"), "caption")
    local s, changed = nxui.dropdown("set_sort_dd", sortLabels, sort)
    if changed then sort = s store.set("sort", s) viewDirty = true end
    nxui.cardEnd()
    nxui.card("set_data")
    if nxui.button("set_export", TR("export"), "default") then act("export") end
    if nxui.button("set_clear", TR("clear_done"), "destructive") then act("ask_clear") end
    nxui.cardEnd()
    nxui.card("set_keys")
    nxui.label("set_keys_h", TR("shortcuts"), "headline")
    nxui.table("set_keys_t", keyCols, keyRows, -1)
    nxui.cardEnd()
    nxui.scrollEnd()
end

function app.draw(w, h)
    gfx.clear(theme.window)
    refreshTokens()
    if viewDirty then rebuildView() end
    nxui.begin(w, h)
    if loadFailed then
        drawLoadFailed()
    elseif confirm then
        drawConfirm()
    elseif editId then
        drawEditor()
    else
        drawHeader()
        local newTab, tabChanged = nxui.tabs("tabs", tabLabels, tab)
        if tabChanged then
            tab, selId, viewDirty = newTab, nil, true
            store.set("tab", tab)
        end
        if tab == 2 then drawSettings(w, h) else drawTasks(w, h) end
        drawFooter()
    end
    nxui.endFrame()
    applyPending()                               -- change the model after the frame was built, never in the middle of it
end

function app.update(dt)
    local now = sys.time()
    if saveAt and now >= saveAt then saveNow() end
    local busy = dirty or (exportState and exportState.key == "exporting")
    if not busy and now - lastActive > IDLE_AFTER then return false end   -- idle: no frames until input
end

-- input ---------------------------------------------------------------------------------------------------------
local function contextMenu()                     -- right click, or X on the controller: acts on the selected task
    local t = selected()
    if not t or composing or confirm or editId or tab == 2 then return end
    local id = t.id
    ui.contextMenu({
        {label = TR("edit"), id = 1},
        {label = t.done and TR("mark_open") or TR("mark_done"), id = 2},
        "-",
        {label = TR("delete"), id = 3},
    }, function(choice)
        if choice == 1 then ACTIONS.edit(id) elseif choice == 2 then ACTIONS.toggle(id) elseif choice == 3 then ACTIONS.ask_delete(id) end
        touch()
        ui.requestFrame()
    end)
end

function app.event(e)
    touch()
    if e.type == "mousedown" and e.button == "right" then
        contextMenu()
    elseif e.type == "keydown" then
        local k = e.key
        if k == "escape" then ACTIONS.escape()
        elseif k == "enter" and composing then ACTIONS.compose_yes()
        elseif e.ctrl and k == "n" then ACTIONS.new()
        elseif e.ctrl and k == "z" then ACTIONS.undo()
        elseif e.ctrl and k == "d" and (editId or selId) then ACTIONS.ask_delete(editId or selId)
        end
    end
end

function app.menu()
    return {{title = TR("title"), items = {
        {label = TR("new"), id = 1, shortcut = "Ctrl+N"},
        {label = TR("undo"), id = 2, shortcut = "Ctrl+Z", enabled = #undo > 0},
        "-",
        {label = TR("export"), id = 3},
        {label = TR("clear_done"), id = 4},
    }}}
end

local MENU = {"new", "undo", "export", "ask_clear"}
function app.onmenu(id)
    local name = MENU[id]
    if name then ACTIONS[name]() touch() end
end

-- quick search and open ----------------------------------------------------------------------------------------
function app.search(q)
    local out, needle = {}, trim(q):lower()
    if needle == "" then return out end
    for _, t in ipairs(data.tasks) do
        if not t.done and t.title:lower():find(needle, 1, true) then
            out[#out + 1] = {title = t.title, subtitle = TR("title"), icon = "description", arg = "task:" .. t.id}
            if #out >= 5 then break end
        end
    end
    return out
end

local function openArg(arg)                      -- "task:<id>" from Quick Search
    local id = tonumber(tostring(arg or ""):match("^task:(%d+)$"))
    if id and findTask(id) then
        tab, selId, query, viewDirty = 0, id, "", true
        openEditor(id)
    end
end
app.open = openArg

-- lifecycle ----------------------------------------------------------------------------------------------------
function app.load(arg)
    sort = math.max(0, math.min(2, math.floor(tonumber(store.get("sort", 0)) or 0)))
    tab = math.max(0, math.min(2, math.floor(tonumber(store.get("tab", 0)) or 0)))
    buildLabels()
    loadFailed = not loadData()
    sys.title(TR("title"))
    openArg(arg)
    touch()
end

function app.suspend() saveNow() end
function app.autosave() saveNow() end
function app.focus(focused) if not focused then saveNow() end touch() end
function app.resume() touch() end
function app.language_changed() buildLabels() touch() end
function app.unsaved() return dirty and status.bad == true end
function app.close() saveNow() return true end

return app
```

## Locale tables

All eight files are required for a new app, with identical keys and identical `{0}` placeholders. They are written below with `\u` escapes so this page stays ASCII; the files may hold the same text as plain UTF-8. Read each language on screen before shipping: matching keys prove nothing about quality.

`lang/en.json`:

```json
{
  "title": "Tasks",
  "n_open": "{0} open",
  "tab_active": "Active",
  "tab_done": "Done",
  "tab_settings": "Settings",
  "pri_low": "Low",
  "pri_normal": "Normal",
  "pri_high": "High",
  "sort_new": "Newest first",
  "sort_pri": "Priority",
  "sort_title": "Title",
  "col_keys": "Keys",
  "col_action": "Action",
  "new": "New task",
  "add": "Add",
  "edit": "Edit",
  "undo": "Undo",
  "delete": "Delete",
  "cancel": "Cancel",
  "back": "Back",
  "retry": "Retry",
  "sc_close": "Close or go back",
  "mark_done": "Mark done",
  "mark_open": "Reopen",
  "search_ph": "Search tasks",
  "compose_ph": "What needs to be done?",
  "note_ph": "Add a note",
  "clear_search": "Clear search",
  "clear_done": "Clear completed",
  "edit_title": "Edit task",
  "field_title": "Title",
  "field_note": "Notes",
  "field_priority": "Priority",
  "field_done": "Completed",
  "sort": "Sort by",
  "export": "Export as text",
  "shortcuts": "Keyboard shortcuts",
  "err_title": "Error: a title is required.",
  "empty_active_h": "No tasks yet",
  "empty_active_b": "Add your first task to get started.",
  "empty_done_h": "Nothing completed yet",
  "empty_done_b": "Finished tasks appear here.",
  "empty_search_h": "No matches",
  "empty_search_b": "No task matches \"{0}\".",
  "confirm_delete_h": "Delete this task?",
  "confirm_delete_b": "\"{0}\" will be removed. You can undo this.",
  "confirm_clear_h": "Clear completed tasks?",
  "confirm_clear_b": "{0} completed tasks will be removed. You can undo this.",
  "load_fail_h": "Your tasks could not be read",
  "load_fail_b": "The task file is damaged. Retry, or start with an empty list; the damaged file is kept as tasks.json.bad.",
  "start_fresh": "Start fresh",
  "saved": "All changes saved",
  "saving": "Saving...",
  "save_fail": "Error: could not save to {0}",
  "exporting": "Exporting...",
  "exported": "Exported to {0}",
  "export_fail": "Error: could not write {0}"
}
```

`lang/tr.json` (Turkish):

```json
{"title":"G\u00f6revler","n_open":"{0} a\u00e7\u0131k","tab_active":"Etkin","tab_done":"Bitenler","tab_settings":"Ayarlar","pri_low":"D\u00fc\u015f\u00fck","pri_normal":"Normal","pri_high":"Y\u00fcksek","sort_new":"En yeni \u00f6nce","sort_pri":"\u00d6ncelik","sort_title":"Ba\u015fl\u0131k","col_keys":"Tu\u015flar","col_action":"\u0130\u015flem","new":"Yeni g\u00f6rev","add":"Ekle","edit":"D\u00fczenle","undo":"Geri al","delete":"Sil","cancel":"Vazge\u00e7","back":"Geri","retry":"Yeniden dene","sc_close":"Kapat veya geri d\u00f6n","mark_done":"Bitti i\u015faretle","mark_open":"Yeniden a\u00e7","search_ph":"G\u00f6revlerde ara","compose_ph":"Ne yap\u0131lmas\u0131 gerekiyor?","note_ph":"Not ekle","clear_search":"Aramay\u0131 temizle","clear_done":"Bitenleri temizle","edit_title":"G\u00f6revi d\u00fczenle","field_title":"Ba\u015fl\u0131k","field_note":"Notlar","field_priority":"\u00d6ncelik","field_done":"Tamamland\u0131","sort":"S\u0131ralama","export":"Metin olarak d\u0131\u015fa aktar","shortcuts":"Klavye k\u0131sayollar\u0131","err_title":"Hata: ba\u015fl\u0131k gerekli.","empty_active_h":"Hen\u00fcz g\u00f6rev yok","empty_active_b":"Ba\u015flamak i\u00e7in ilk g\u00f6revinizi ekleyin.","empty_done_h":"Hen\u00fcz biten yok","empty_done_b":"Tamamlanan g\u00f6revler burada g\u00f6r\u00fcn\u00fcr.","empty_search_h":"E\u015fle\u015fme yok","empty_search_b":"\"{0}\" ile e\u015fle\u015fen g\u00f6rev yok.","confirm_delete_h":"Bu g\u00f6rev silinsin mi?","confirm_delete_b":"\"{0}\" kald\u0131r\u0131lacak. Geri alabilirsiniz.","confirm_clear_h":"Biten g\u00f6revler temizlensin mi?","confirm_clear_b":"{0} biten g\u00f6rev kald\u0131r\u0131lacak. Geri alabilirsiniz.","load_fail_h":"G\u00f6revleriniz okunamad\u0131","load_fail_b":"G\u00f6rev dosyas\u0131 bozuk. Yeniden deneyin ya da bo\u015f bir listeyle ba\u015flay\u0131n; bozuk dosya tasks.json.bad olarak saklan\u0131r.","start_fresh":"S\u0131f\u0131rdan ba\u015fla","saved":"T\u00fcm de\u011fi\u015fiklikler kaydedildi","saving":"Kaydediliyor...","save_fail":"Hata: {0} dosyas\u0131na kaydedilemedi","exporting":"D\u0131\u015fa aktar\u0131l\u0131yor...","exported":"{0} konumuna aktar\u0131ld\u0131","export_fail":"Hata: {0} yaz\u0131lamad\u0131"}
```

`lang/de.json` (German):

```json
{"title":"Aufgaben","n_open":"{0} offen","tab_active":"Aktiv","tab_done":"Erledigt","tab_settings":"Einstellungen","pri_low":"Niedrig","pri_normal":"Normal","pri_high":"Hoch","sort_new":"Neueste zuerst","sort_pri":"Priorit\u00e4t","sort_title":"Titel","col_keys":"Tasten","col_action":"Aktion","new":"Neue Aufgabe","add":"Hinzuf\u00fcgen","edit":"Bearbeiten","undo":"R\u00fcckg\u00e4ngig","delete":"L\u00f6schen","cancel":"Abbrechen","back":"Zur\u00fcck","retry":"Erneut versuchen","sc_close":"Schlie\u00dfen oder zur\u00fcck","mark_done":"Erledigt","mark_open":"Wieder \u00f6ffnen","search_ph":"Aufgaben suchen","compose_ph":"Was ist zu tun?","note_ph":"Notiz hinzuf\u00fcgen","clear_search":"Suche l\u00f6schen","clear_done":"Erledigte entfernen","edit_title":"Aufgabe bearbeiten","field_title":"Titel","field_note":"Notizen","field_priority":"Priorit\u00e4t","field_done":"Abgeschlossen","sort":"Sortieren nach","export":"Als Text exportieren","shortcuts":"Tastenk\u00fcrzel","err_title":"Fehler: Ein Titel ist erforderlich.","empty_active_h":"Noch keine Aufgaben","empty_active_b":"F\u00fcge deine erste Aufgabe hinzu.","empty_done_h":"Noch nichts erledigt","empty_done_b":"Erledigte Aufgaben erscheinen hier.","empty_search_h":"Keine Treffer","empty_search_b":"Keine Aufgabe passt zu \"{0}\".","confirm_delete_h":"Diese Aufgabe l\u00f6schen?","confirm_delete_b":"\"{0}\" wird entfernt. Du kannst das r\u00fcckg\u00e4ngig machen.","confirm_clear_h":"Erledigte Aufgaben entfernen?","confirm_clear_b":"{0} erledigte Aufgaben werden entfernt. Du kannst das r\u00fcckg\u00e4ngig machen.","load_fail_h":"Deine Aufgaben konnten nicht gelesen werden","load_fail_b":"Die Aufgabendatei ist besch\u00e4digt. Versuche es erneut oder beginne mit einer leeren Liste; die besch\u00e4digte Datei bleibt als tasks.json.bad erhalten.","start_fresh":"Neu beginnen","saved":"Alle \u00c4nderungen gespeichert","saving":"Speichern...","save_fail":"Fehler: Speichern in {0} nicht m\u00f6glich","exporting":"Exportiere...","exported":"Exportiert nach {0}","export_fail":"Fehler: {0} konnte nicht geschrieben werden"}
```

`lang/es.json` (Spanish):

```json
{"title":"Tareas","n_open":"{0} abiertas","tab_active":"Activas","tab_done":"Hechas","tab_settings":"Ajustes","pri_low":"Baja","pri_normal":"Normal","pri_high":"Alta","sort_new":"M\u00e1s recientes primero","sort_pri":"Prioridad","sort_title":"T\u00edtulo","col_keys":"Teclas","col_action":"Acci\u00f3n","new":"Nueva tarea","add":"A\u00f1adir","edit":"Editar","undo":"Deshacer","delete":"Eliminar","cancel":"Cancelar","back":"Atr\u00e1s","retry":"Reintentar","sc_close":"Cerrar o volver","mark_done":"Marcar hecha","mark_open":"Reabrir","search_ph":"Buscar tareas","compose_ph":"\u00bfQu\u00e9 hay que hacer?","note_ph":"A\u00f1adir una nota","clear_search":"Borrar b\u00fasqueda","clear_done":"Borrar completadas","edit_title":"Editar tarea","field_title":"T\u00edtulo","field_note":"Notas","field_priority":"Prioridad","field_done":"Completada","sort":"Ordenar por","export":"Exportar como texto","shortcuts":"Atajos de teclado","err_title":"Error: se necesita un t\u00edtulo.","empty_active_h":"A\u00fan no hay tareas","empty_active_b":"A\u00f1ade tu primera tarea para empezar.","empty_done_h":"Nada completado todav\u00eda","empty_done_b":"Las tareas terminadas aparecen aqu\u00ed.","empty_search_h":"Sin resultados","empty_search_b":"Ninguna tarea coincide con \"{0}\".","confirm_delete_h":"\u00bfEliminar esta tarea?","confirm_delete_b":"Se eliminar\u00e1 \"{0}\". Puedes deshacerlo.","confirm_clear_h":"\u00bfBorrar las tareas completadas?","confirm_clear_b":"Se eliminar\u00e1n {0} tareas completadas. Puedes deshacerlo.","load_fail_h":"No se pudieron leer tus tareas","load_fail_b":"El archivo de tareas est\u00e1 da\u00f1ado. Reintenta o empieza con una lista vac\u00eda; el archivo da\u00f1ado se conserva como tasks.json.bad.","start_fresh":"Empezar de cero","saved":"Todos los cambios guardados","saving":"Guardando...","save_fail":"Error: no se pudo guardar en {0}","exporting":"Exportando...","exported":"Exportado a {0}","export_fail":"Error: no se pudo escribir {0}"}
```

`lang/fr.json` (French):

```json
{"title":"T\u00e2ches","n_open":"{0} ouvertes","tab_active":"Actives","tab_done":"Termin\u00e9es","tab_settings":"R\u00e9glages","pri_low":"Basse","pri_normal":"Normale","pri_high":"Haute","sort_new":"Plus r\u00e9centes d'abord","sort_pri":"Priorit\u00e9","sort_title":"Titre","col_keys":"Touches","col_action":"Action","new":"Nouvelle t\u00e2che","add":"Ajouter","edit":"Modifier","undo":"Annuler","delete":"Supprimer","cancel":"Annuler","back":"Retour","retry":"R\u00e9essayer","sc_close":"Fermer ou revenir","mark_done":"Terminer","mark_open":"Rouvrir","search_ph":"Rechercher des t\u00e2ches","compose_ph":"Que faut-il faire ?","note_ph":"Ajouter une note","clear_search":"Effacer la recherche","clear_done":"Effacer les termin\u00e9es","edit_title":"Modifier la t\u00e2che","field_title":"Titre","field_note":"Notes","field_priority":"Priorit\u00e9","field_done":"Termin\u00e9e","sort":"Trier par","export":"Exporter en texte","shortcuts":"Raccourcis clavier","err_title":"Erreur : un titre est requis.","empty_active_h":"Aucune t\u00e2che pour le moment","empty_active_b":"Ajoutez votre premi\u00e8re t\u00e2che pour commencer.","empty_done_h":"Rien de termin\u00e9 pour le moment","empty_done_b":"Les t\u00e2ches termin\u00e9es apparaissent ici.","empty_search_h":"Aucun r\u00e9sultat","empty_search_b":"Aucune t\u00e2che ne correspond \u00e0 \"{0}\".","confirm_delete_h":"Supprimer cette t\u00e2che ?","confirm_delete_b":"\"{0}\" sera supprim\u00e9e. Vous pouvez annuler.","confirm_clear_h":"Effacer les t\u00e2ches termin\u00e9es ?","confirm_clear_b":"{0} t\u00e2ches termin\u00e9es seront supprim\u00e9es. Vous pouvez annuler.","load_fail_h":"Vos t\u00e2ches n'ont pas pu \u00eatre lues","load_fail_b":"Le fichier de t\u00e2ches est endommag\u00e9. R\u00e9essayez ou repartez d'une liste vide ; le fichier endommag\u00e9 est conserv\u00e9 sous tasks.json.bad.","start_fresh":"Repartir de z\u00e9ro","saved":"Toutes les modifications sont enregistr\u00e9es","saving":"Enregistrement...","save_fail":"Erreur : enregistrement impossible dans {0}","exporting":"Exportation...","exported":"Export\u00e9 vers {0}","export_fail":"Erreur : \u00e9criture impossible dans {0}"}
```

`lang/ja.json` (Japanese):

```json
{"title":"\u30bf\u30b9\u30af","n_open":"\u672a\u5b8c\u4e86 {0} \u4ef6","tab_active":"\u9032\u884c\u4e2d","tab_done":"\u5b8c\u4e86","tab_settings":"\u8a2d\u5b9a","pri_low":"\u4f4e","pri_normal":"\u6a19\u6e96","pri_high":"\u9ad8","sort_new":"\u65b0\u3057\u3044\u9806","sort_pri":"\u512a\u5148\u5ea6","sort_title":"\u30bf\u30a4\u30c8\u30eb","col_keys":"\u30ad\u30fc","col_action":"\u64cd\u4f5c","new":"\u65b0\u3057\u3044\u30bf\u30b9\u30af","add":"\u8ffd\u52a0","edit":"\u7de8\u96c6","undo":"\u5143\u306b\u623b\u3059","delete":"\u524a\u9664","cancel":"\u30ad\u30e3\u30f3\u30bb\u30eb","back":"\u623b\u308b","retry":"\u518d\u8a66\u884c","sc_close":"\u9589\u3058\u308b / \u623b\u308b","mark_done":"\u5b8c\u4e86\u306b\u3059\u308b","mark_open":"\u672a\u5b8c\u4e86\u306b\u623b\u3059","search_ph":"\u30bf\u30b9\u30af\u3092\u691c\u7d22","compose_ph":"\u4f55\u3092\u3057\u307e\u3059\u304b?","note_ph":"\u30e1\u30e2\u3092\u8ffd\u52a0","clear_search":"\u691c\u7d22\u3092\u30af\u30ea\u30a2","clear_done":"\u5b8c\u4e86\u6e08\u307f\u3092\u524a\u9664","edit_title":"\u30bf\u30b9\u30af\u3092\u7de8\u96c6","field_title":"\u30bf\u30a4\u30c8\u30eb","field_note":"\u30e1\u30e2","field_priority":"\u512a\u5148\u5ea6","field_done":"\u5b8c\u4e86\u6e08\u307f","sort":"\u4e26\u3079\u66ff\u3048","export":"\u30c6\u30ad\u30b9\u30c8\u3067\u66f8\u304d\u51fa\u3059","shortcuts":"\u30ad\u30fc\u30dc\u30fc\u30c9\u30b7\u30e7\u30fc\u30c8\u30ab\u30c3\u30c8","err_title":"\u30a8\u30e9\u30fc: \u30bf\u30a4\u30c8\u30eb\u304c\u5fc5\u8981\u3067\u3059\u3002","empty_active_h":"\u30bf\u30b9\u30af\u306f\u307e\u3060\u3042\u308a\u307e\u305b\u3093","empty_active_b":"\u6700\u521d\u306e\u30bf\u30b9\u30af\u3092\u8ffd\u52a0\u3057\u307e\u3057\u3087\u3046\u3002","empty_done_h":"\u5b8c\u4e86\u3057\u305f\u30bf\u30b9\u30af\u306f\u307e\u3060\u3042\u308a\u307e\u305b\u3093","empty_done_b":"\u5b8c\u4e86\u3057\u305f\u30bf\u30b9\u30af\u306f\u3053\u3053\u306b\u8868\u793a\u3055\u308c\u307e\u3059\u3002","empty_search_h":"\u4e00\u81f4\u3059\u308b\u3082\u306e\u304c\u3042\u308a\u307e\u305b\u3093","empty_search_b":"\u300c{0}\u300d\u306b\u4e00\u81f4\u3059\u308b\u30bf\u30b9\u30af\u306f\u3042\u308a\u307e\u305b\u3093\u3002","confirm_delete_h":"\u3053\u306e\u30bf\u30b9\u30af\u3092\u524a\u9664\u3057\u307e\u3059\u304b?","confirm_delete_b":"\u300c{0}\u300d\u3092\u524a\u9664\u3057\u307e\u3059\u3002\u5143\u306b\u623b\u305b\u307e\u3059\u3002","confirm_clear_h":"\u5b8c\u4e86\u3057\u305f\u30bf\u30b9\u30af\u3092\u524a\u9664\u3057\u307e\u3059\u304b?","confirm_clear_b":"\u5b8c\u4e86\u6e08\u307f\u306e {0} \u4ef6\u3092\u524a\u9664\u3057\u307e\u3059\u3002\u5143\u306b\u623b\u305b\u307e\u3059\u3002","load_fail_h":"\u30bf\u30b9\u30af\u3092\u8aad\u307f\u8fbc\u3081\u307e\u305b\u3093\u3067\u3057\u305f","load_fail_b":"\u30bf\u30b9\u30af\u30d5\u30a1\u30a4\u30eb\u304c\u58ca\u308c\u3066\u3044\u307e\u3059\u3002\u518d\u8a66\u884c\u3059\u308b\u304b\u3001\u7a7a\u306e\u30ea\u30b9\u30c8\u3067\u59cb\u3081\u3066\u304f\u3060\u3055\u3044\u3002\u58ca\u308c\u305f\u30d5\u30a1\u30a4\u30eb\u306f tasks.json.bad \u3068\u3057\u3066\u6b8b\u308a\u307e\u3059\u3002","start_fresh":"\u6700\u521d\u304b\u3089\u3084\u308a\u76f4\u3059","saved":"\u3059\u3079\u3066\u306e\u5909\u66f4\u3092\u4fdd\u5b58\u3057\u307e\u3057\u305f","saving":"\u4fdd\u5b58\u4e2d...","save_fail":"\u30a8\u30e9\u30fc: {0} \u306b\u4fdd\u5b58\u3067\u304d\u307e\u305b\u3093\u3067\u3057\u305f","exporting":"\u66f8\u304d\u51fa\u3057\u4e2d...","exported":"{0} \u306b\u66f8\u304d\u51fa\u3057\u307e\u3057\u305f","export_fail":"\u30a8\u30e9\u30fc: {0} \u306b\u66f8\u304d\u8fbc\u3081\u307e\u305b\u3093\u3067\u3057\u305f"}
```

`lang/ko.json` (Korean):

```json
{"title":"\ud560 \uc77c","n_open":"\uc9c4\ud589 \uc911 {0}\uac1c","tab_active":"\uc9c4\ud589 \uc911","tab_done":"\uc644\ub8cc","tab_settings":"\uc124\uc815","pri_low":"\ub0ae\uc74c","pri_normal":"\ubcf4\ud1b5","pri_high":"\ub192\uc74c","sort_new":"\ucd5c\uc2e0\uc21c","sort_pri":"\uc6b0\uc120\uc21c\uc704","sort_title":"\uc81c\ubaa9","col_keys":"\ud0a4","col_action":"\ub3d9\uc791","new":"\uc0c8 \ud560 \uc77c","add":"\ucd94\uac00","edit":"\ud3b8\uc9d1","undo":"\uc2e4\ud589 \ucde8\uc18c","delete":"\uc0ad\uc81c","cancel":"\ucde8\uc18c","back":"\ub4a4\ub85c","retry":"\ub2e4\uc2dc \uc2dc\ub3c4","sc_close":"\ub2eb\uae30 \ub610\ub294 \ub4a4\ub85c","mark_done":"\uc644\ub8cc\ub85c \ud45c\uc2dc","mark_open":"\ub2e4\uc2dc \uc5f4\uae30","search_ph":"\ud560 \uc77c \uac80\uc0c9","compose_ph":"\ubb34\uc5c7\uc744 \ud574\uc57c \ud558\ub098\uc694?","note_ph":"\uba54\ubaa8 \ucd94\uac00","clear_search":"\uac80\uc0c9 \uc9c0\uc6b0\uae30","clear_done":"\uc644\ub8cc \ud56d\ubaa9 \uc0ad\uc81c","edit_title":"\ud560 \uc77c \ud3b8\uc9d1","field_title":"\uc81c\ubaa9","field_note":"\uba54\ubaa8","field_priority":"\uc6b0\uc120\uc21c\uc704","field_done":"\uc644\ub8cc\ub428","sort":"\uc815\ub82c \uae30\uc900","export":"\ud14d\uc2a4\ud2b8\ub85c \ub0b4\ubcf4\ub0b4\uae30","shortcuts":"\ud0a4\ubcf4\ub4dc \ub2e8\ucd95\ud0a4","err_title":"\uc624\ub958: \uc81c\ubaa9\uc774 \ud544\uc694\ud569\ub2c8\ub2e4.","empty_active_h":"\uc544\uc9c1 \ud560 \uc77c\uc774 \uc5c6\uc2b5\ub2c8\ub2e4","empty_active_b":"\uccab \ubc88\uc9f8 \ud560 \uc77c\uc744 \ucd94\uac00\ud574 \ubcf4\uc138\uc694.","empty_done_h":"\uc644\ub8cc\ud55c \ud56d\ubaa9\uc774 \uc5c6\uc2b5\ub2c8\ub2e4","empty_done_b":"\ub05d\ub0b8 \ud560 \uc77c\uc774 \uc5ec\uae30\uc5d0 \ud45c\uc2dc\ub429\ub2c8\ub2e4.","empty_search_h":"\uac80\uc0c9 \uacb0\uacfc \uc5c6\uc74c","empty_search_b":"\"{0}\"\uc640(\uacfc) \uc77c\uce58\ud558\ub294 \ud560 \uc77c\uc774 \uc5c6\uc2b5\ub2c8\ub2e4.","confirm_delete_h":"\uc774 \ud560 \uc77c\uc744 \uc0ad\uc81c\ud560\uae4c\uc694?","confirm_delete_b":"\"{0}\"\uc774(\uac00) \uc0ad\uc81c\ub429\ub2c8\ub2e4. \uc2e4\ud589 \ucde8\uc18c\ud560 \uc218 \uc788\uc2b5\ub2c8\ub2e4.","confirm_clear_h":"\uc644\ub8cc\ud55c \ud560 \uc77c\uc744 \uc0ad\uc81c\ud560\uae4c\uc694?","confirm_clear_b":"\uc644\ub8cc\ub41c {0}\uac1c\uac00 \uc0ad\uc81c\ub429\ub2c8\ub2e4. \uc2e4\ud589 \ucde8\uc18c\ud560 \uc218 \uc788\uc2b5\ub2c8\ub2e4.","load_fail_h":"\ud560 \uc77c\uc744 \uc77d\uc744 \uc218 \uc5c6\uc2b5\ub2c8\ub2e4","load_fail_b":"\ud560 \uc77c \ud30c\uc77c\uc774 \uc190\uc0c1\ub418\uc5c8\uc2b5\ub2c8\ub2e4. \ub2e4\uc2dc \uc2dc\ub3c4\ud558\uac70\ub098 \ube48 \ubaa9\ub85d\uc73c\ub85c \uc2dc\uc791\ud558\uc138\uc694. \uc190\uc0c1\ub41c \ud30c\uc77c\uc740 tasks.json.bad\ub85c \ubcf4\uad00\ub429\ub2c8\ub2e4.","start_fresh":"\uc0c8\ub85c \uc2dc\uc791","saved":"\ubaa8\ub4e0 \ubcc0\uacbd \uc0ac\ud56d\uc774 \uc800\uc7a5\ub418\uc5c8\uc2b5\ub2c8\ub2e4","saving":"\uc800\uc7a5 \uc911...","save_fail":"\uc624\ub958: {0}\uc5d0 \uc800\uc7a5\ud560 \uc218 \uc5c6\uc2b5\ub2c8\ub2e4","exporting":"\ub0b4\ubcf4\ub0b4\ub294 \uc911...","exported":"{0}(\uc73c)\ub85c \ub0b4\ubcf4\ub0c8\uc2b5\ub2c8\ub2e4","export_fail":"\uc624\ub958: {0}\uc5d0 \uc4f8 \uc218 \uc5c6\uc2b5\ub2c8\ub2e4"}
```

`lang/zh.json` (Chinese):

```json
{"title":"\u4efb\u52a1","n_open":"{0} \u9879\u672a\u5b8c\u6210","tab_active":"\u8fdb\u884c\u4e2d","tab_done":"\u5df2\u5b8c\u6210","tab_settings":"\u8bbe\u7f6e","pri_low":"\u4f4e","pri_normal":"\u666e\u901a","pri_high":"\u9ad8","sort_new":"\u6700\u65b0\u4f18\u5148","sort_pri":"\u4f18\u5148\u7ea7","sort_title":"\u6807\u9898","col_keys":"\u6309\u952e","col_action":"\u64cd\u4f5c","new":"\u65b0\u5efa\u4efb\u52a1","add":"\u6dfb\u52a0","edit":"\u7f16\u8f91","undo":"\u64a4\u9500","delete":"\u5220\u9664","cancel":"\u53d6\u6d88","back":"\u8fd4\u56de","retry":"\u91cd\u8bd5","sc_close":"\u5173\u95ed\u6216\u8fd4\u56de","mark_done":"\u6807\u8bb0\u5b8c\u6210","mark_open":"\u91cd\u65b0\u6253\u5f00","search_ph":"\u641c\u7d22\u4efb\u52a1","compose_ph":"\u9700\u8981\u505a\u4ec0\u4e48?","note_ph":"\u6dfb\u52a0\u5907\u6ce8","clear_search":"\u6e05\u9664\u641c\u7d22","clear_done":"\u6e05\u9664\u5df2\u5b8c\u6210","edit_title":"\u7f16\u8f91\u4efb\u52a1","field_title":"\u6807\u9898","field_note":"\u5907\u6ce8","field_priority":"\u4f18\u5148\u7ea7","field_done":"\u5df2\u5b8c\u6210","sort":"\u6392\u5e8f\u65b9\u5f0f","export":"\u5bfc\u51fa\u4e3a\u6587\u672c","shortcuts":"\u952e\u76d8\u5feb\u6377\u952e","err_title":"\u9519\u8bef:\u5fc5\u987b\u586b\u5199\u6807\u9898\u3002","empty_active_h":"\u8fd8\u6ca1\u6709\u4efb\u52a1","empty_active_b":"\u6dfb\u52a0\u7b2c\u4e00\u4e2a\u4efb\u52a1\u5f00\u59cb\u5427\u3002","empty_done_h":"\u8fd8\u6ca1\u6709\u5df2\u5b8c\u6210\u7684\u4efb\u52a1","empty_done_b":"\u5b8c\u6210\u7684\u4efb\u52a1\u4f1a\u663e\u793a\u5728\u8fd9\u91cc\u3002","empty_search_h":"\u6ca1\u6709\u5339\u914d\u9879","empty_search_b":"\u6ca1\u6709\u4efb\u52a1\u5339\u914d\u201c{0}\u201d\u3002","confirm_delete_h":"\u5220\u9664\u6b64\u4efb\u52a1?","confirm_delete_b":"\u201c{0}\u201d\u5c06\u88ab\u5220\u9664\u3002\u60a8\u53ef\u4ee5\u64a4\u9500\u3002","confirm_clear_h":"\u6e05\u9664\u5df2\u5b8c\u6210\u7684\u4efb\u52a1?","confirm_clear_b":"\u5c06\u5220\u9664 {0} \u9879\u5df2\u5b8c\u6210\u7684\u4efb\u52a1\u3002\u60a8\u53ef\u4ee5\u64a4\u9500\u3002","load_fail_h":"\u65e0\u6cd5\u8bfb\u53d6\u60a8\u7684\u4efb\u52a1","load_fail_b":"\u4efb\u52a1\u6587\u4ef6\u5df2\u635f\u574f\u3002\u8bf7\u91cd\u8bd5,\u6216\u4ece\u7a7a\u5217\u8868\u5f00\u59cb;\u635f\u574f\u7684\u6587\u4ef6\u4f1a\u4fdd\u7559\u4e3a tasks.json.bad\u3002","start_fresh":"\u91cd\u65b0\u5f00\u59cb","saved":"\u6240\u6709\u66f4\u6539\u5df2\u4fdd\u5b58","saving":"\u6b63\u5728\u4fdd\u5b58...","save_fail":"\u9519\u8bef:\u65e0\u6cd5\u4fdd\u5b58\u5230 {0}","exporting":"\u6b63\u5728\u5bfc\u51fa...","exported":"\u5df2\u5bfc\u51fa\u5230 {0}","export_fail":"\u9519\u8bef:\u65e0\u6cd5\u5199\u5165 {0}"}
```

## How the app is built

One frame, three phases: `nxui.begin(w, h)`, containers and widgets with stable string ids, `nxui.endFrame()`. Rules the code follows, and why:

- **Change the model after the frame.** Buttons only record a click with `act(name, arg)`; `applyPending()` runs after `endFrame`. The tree is never half-built when data changes. Text edits are the exception: a field returns the new text and the code stores it at once.
- **Ids are stable and unique.** Never build an id from changing text. Reuse of one id for two widgets in a frame breaks focus and state.
- **Rebuild lists only when the data changes.** `viewDirty` guards `rebuildView()`; the row strings and the translated label tables (`buildLabels`) are not rebuilt every frame.
- **No file, network or JSON work in `draw`.** Loading happens in `app.load`, saving in `update` (debounced) and in lifecycle callbacks.
- **Tokens, not literals.** `nxui.tokens()` gives spacing (`space2` = 8, `space4` = 16) and `controlRegular`; the app re-reads it when `theme.dark` changes. Colors come from `theme.*` (`gfx.clear(theme.window)`), never from hex literals. Text sizes come from the label roles `"title"`, `"headline"`, `"body"`, `"caption"`. NXUI itself follows light, dark and high contrast and the OS text scale.
- **Index base.** NXUI indexes are 0-based in every language (`tabs`, `dropdown`, `table`, `virtuallist`); Lua tables are 1-based. The code converts in one place (`view[row + 1]`).

Facts about NXUI that the code works around (read from the host; check them again when the SDK changes):

- `nxui.textfield` is single line and holds up to 511 bytes. The app clips input by characters (`clip`) and keeps notes short. Long multi-line text needs another design (several fields, or a file picked with `ui.openFile`).
- `nxui.virtuallist` takes plain strings and a row height. Rows cannot hold buttons or images; selection returns the row index. Give it a height (`viewH`) that fits the window: the code subtracts `LIST_CHROME` (padding, header, tabs, toolbar, footer) and `ACTION_H` per action row from the window height. **`LIST_CHROME = 232` is an estimate, not a measurement: set it from a 720p screenshot.**
- `nxui.dialog` is an inline sheet (about 420 x 200) in the layout, not an overlay with a backdrop, and it returns `true` after a click on the sheet, Cancel included. It cannot tell confirm from cancel, so destructive actions use the app's own confirmation card with a separate Cancel and Delete button, Cancel first.
- `nxui.label` has no color argument and `nxui.badge` ignores its color. State is carried by words ("Error: ..."), never by color alone.
- There is no programmatic focus for a text field and no way to read the position of a widget. Layout that needs absolute coordinates draws with `gfx` outside the nxui viewport (see the networked recipe) or avoids them.
- `ui.contextMenu` opens at the pointer but cannot tell which row was hit, so the menu acts on the selected task.

### Controller, keyboard, touch

- `nxui.endFrame()` already routes pointer, touch, D-pad or arrow keys (spatial focus), A (activate) and B or Escape (cancel) into the tree. Do not call `nxui.moveFocus` or `nxui.activateFocused` for ordinary navigation; that would move focus twice.
- Call them only for bindings you add yourself. With `"gamepad": true` the app receives `paddown` events instead of the cursor, and must forward them:

```lua
local DIR = {up = 0, down = 1, left = 2, right = 3}     -- moveFocus takes an integer, never a string
function app.event(e)
  if e.type == "paddown" then
    if DIR[e.pad] then nxui.moveFocus(DIR[e.pad])
    elseif e.pad == "a" then nxui.activateFocused()
    elseif e.pad == "b" then ACTIONS.escape() end
  end
end
```

- Keyboard shortcuts are handled in `app.event` (`e.ctrl`, `e.key`). The `shortcut` text in `app.menu` is a label only; the shell does not trigger it. Never bind keys the OS owns (Ctrl+W, Ctrl+Q, Ctrl+M, Ctrl+Space, Alt+Tab, Ctrl+/). Do not use a bare `delete`, `enter` or letter key as a shortcut while a text field can have focus: the key also edits the text.
- Every shortcut has a visible button or menu entry, and every action works without touch (docked mode has no touch screen) and without a pointer.
- Touch targets are at least 44 px: `ROW_H` is `max(44, controlRegular + 2 * space2)`; buttons come from NXUI at the OS control height.

### Data and lifecycle

- Data is one JSON file. `loadData` validates the shape and normalizes every field; a file that cannot be read shows a recovery screen and is never overwritten (`start_fresh` keeps a `.bad` copy first).
- Writes are debounced (1 s) and also happen in `app.suspend`, `app.autosave`, `app.focus(false)` and `app.close`. A failed write keeps the data dirty, shows an error in the footer and retries.
- Undo stores JSON snapshots of the task list (20 steps); one editing session of one task is one undo step.
- `app.update` returns `false` after 2 s without input, so the window is drawn only when something changes (SDK 1.16). Return to drawing on any input event, timer or `ui.requestFrame()`; async callbacks call `ui.requestFrame()`. Never return `false` while a write, export or animation is pending. If a scroll fling or caret stops early on a device, raise `IDLE_AFTER`.
- Resize needs no code: every size derives from the `w, h` that `draw` receives. Narrow windows (`STACK_W`) move the Undo button to its own row.
- `app.language_changed` rebuilds the translated label tables.
- `app.search` and `app.open` make tasks reachable from Quick Search (`arg = "task:<id>"`).

## UX rules

- **Hierarchy.** One title per screen (`"title"` role), card sections with a `"headline"`, field labels as `"caption"`, content as `"body"`. One primary button per screen (New task, Add, Back from the editor); everything else is default, plain or destructive.
- **Spacing.** Use `T.space2` (8) between related controls and cards, `T.space4` (16) for the window padding that NXUI applies itself. Do not add pixel gaps of your own; use `nxui.spacer` with a token if you must.
- **Empty states.** Every list has one: a headline that says what is missing, one sentence that says what to do, and the primary action (first run), a clear-search button (no match) or nothing (done tab).
- **Loading and busy states.** The only slow operation here is the export dialog: it shows "Exporting..." in the footer and never blocks input. A cancelled picker is not an error. If you add a slow step, show a real phase and a way out; never an endless spinner.
- **Errors.** Say what failed and what the user can do ("Error: could not save to tasks.json"). Keep the user's data in memory; retry automatically where it is safe.
- **Destructive actions.** Delete and Clear completed ask first on a card that names the item, with Cancel first and focused; every destructive action is also undoable (Ctrl+Z, the Undo button).
- **Text.** Sentence case, short labels, no hard-coded visible string outside the eight tables. Leave room for the longest language (German) and check ja, ko and zh glyphs.
- **Inputs.** Validate on leaving the editor (empty title blocks Back and shows the error), never with a pop-up. Placeholders show an example, never the only label.
- **Status.** Words plus a state ("All changes saved", "Saving...", "Error: ..."); color is never the only signal.

## Checks

Run from `<repo>`. All must exit 0 before the app is called done.

```text
python SDK/Tools/nxv/nxv.py check <project>
python SDK/Tools/nxv/nxv_i18n.py --check <project>
python SDK/Tools/nxv/nxv.py pack <project> -o SDK/AI/golden/.packages/tasks.nxvapp
```

- `check` validates the manifest, the permissions, the design rules for scripts and the eight locale files. Add `--sdk <Nexvyn OS source checkout>` (or set `NEXVYN_SDK`) and `--frames 600` to also run the Lua checker, a mock-SDK smoke run (`tools/lua_check.py`, needs `pip install lupa`). The mock never edits text, picks rows or loses a file, so it proves syntax and API names, not behavior.
- `pack` must write the package outside the source folder.
- Run the app on the console or in Studio (Run). The PC checks do not execute NXUI layout: `LIST_CHROME`, wrapping, the longest locale and the idle frames can only be judged on screen.

## UX acceptance list

Tick each line after looking at the running app. A box that was not seen is not ticked.

- [ ] First run shows the empty state with one primary action; no dead button anywhere.
- [ ] Add a task with the keyboard (Ctrl+N, type, Enter), with touch, and with the controller only (docked, no touch).
- [ ] Selecting, editing, marking done, deleting and undoing each work, and each leaves the list and the counters correct.
- [ ] Delete asks first; Cancel changes nothing; Escape cancels; Undo restores the task.
- [ ] Search narrows the list by title and note; a search without a match shows the clear-search state; clearing restores the list.
- [ ] An empty title cannot be saved and the error says why.
- [ ] Kill the app (close the window) right after typing: reopen and the last edit is there. Repeat with suspend and resume.
- [ ] Damage `tasks.json` by hand: the recovery screen appears, Retry works, Start fresh keeps `tasks.json.bad`.
- [ ] Light, dark and high contrast all stay readable; focus is always visible.
- [ ] At 480 x 320 and at full screen nothing is cut or overlapped; the list fills the window without a gap or a clipped last row (tune `LIST_CHROME`).
- [ ] German, Japanese, Korean and Chinese tables show no cut text at the largest OS text scale.
- [ ] Right click (or X on the controller) opens the context menu for the selected task.
- [ ] Idle for 3 s: the OS performance panel (Ctrl+Alt+P) shows the frame cost drop; any input wakes the app at once.
- [ ] Controller: D-pad reaches every control, A activates, B goes back; no action needs touch.

## Performance budget

Lua utility profile: 24 MB, 60 fps.

These are proposed device targets, not measurements: frame work P95 <= 16.667 ms at 60 Hz; late presents <= 1%; resize request-to-present P95 <= 50 ms; launch-to-window <= 50 ms; memory growth <= ~43 KB per open/close cycle after warm-up. There is no guaranteed RAM allocation per app. Host or emulator results are never device measurements; name the environment of every number you report.

## Checklist

- [ ] `nxv.py check` and `nxv_i18n.py --check` exit 0; `pack` wrote a package outside the source folder.
- [ ] Every item of the UX acceptance list above is ticked from a real run, or listed as not tested.
- [ ] Exercise `app.suspend`, `app.resume`, `app.focus` and `app.close`: state saved, no work lost, no stale callback after close.
- [ ] Test held, pressed, released and cancelled input separately; a focus loss must not become a click.
- [ ] Test controller, keyboard and touch, handheld and docked, minimum size and fullscreen changes.
- [ ] Measure the proposed device budget on hardware; remove generated package files from the source folder.

## Common mistakes

- Calling `nxui.dialog` for a confirmation (Cancel also reports true).
- Changing data in the middle of the frame, or building widget ids from user text.
- Reading files, decoding JSON or sorting the list inside `draw`.
- Binding `delete`, `enter` or a bare letter while a text field can have focus.
- Hard-coded colors, pixel gaps and English strings; a locale table with missing keys or different placeholders.
- Calling `nxui.moveFocus` for D-pad input that NXUI already routes (double focus move), or passing a string direction.
- Returning `false` from `update` while a save or an async result is pending.
- Treating a cancelled file picker as an error; overwriting a data file that failed to load.
- Expecting the PC checks to run the layout; claiming a device result from the mock run.

## Native alternative

Use this only when the app needs substantial native processing or an existing C/C++ dependency. Run native commands from `<kit>`, which means `SDK/Languages/c/native-kit`, and create into an absent destination:

```text
python tools/nxv_native new native-app --template app --dir <repo>/SDK/AI/golden
python tools/nxv_native build <project>
python tools/nxv_native check-win <project>/build/<name>.nxvmod
python tools/nxv_native check-design <project>
python tools/nxv_native package <project>
```

Golden source: `SDK/Samples/c/golden/native-app/` (read its README first; creation writes the stock template). A native window has its own OpenGL context, so NXUI does not paint there: draw with Dear ImGui through the OS frame layer.

- Every frame goes through `nxn_os_frame_begin` / `nxn_os_frame_end` (header `nxn_os_ui.h`); clear with `nxn_os_clear_color`; use the `nxn_os_*` widgets and `NXN_S()` for every pixel size. Never use `io.FontGlobalScale`, `SetWindowFontScale`, fonts of your own or raw `ImGui::Button`-style widgets (`check-design` fails them).
- Use `nxn_pick` for user-selected files and `nxn_fs_*` for app data; reads and writes never happen in the draw path.
- ABI v1 is frozen (`NXN_ABI_VERSION = 1`, headers 1.2): C boundary, opaque handles, size-first versioned structs. New imports need a higher `minNative`; script `minSdk` and `targetSdk` are separate. Query optional capabilities and keep a fallback. Modules run in-process with no memory isolation.
- Lifecycle and resize: handle quit, focus, suspend and resume events; on resize keep the old surface and retry `nxn_display_resize` on a later frame when it reports Busy; never spin on Busy.
- The same UX rules, acceptance list and locale tables apply. Performance targets are the proposed device targets above with a native profile of your own; there is no guaranteed RAM allocation.

Reading: [App quality standard](../../Guides/APP_QUALITY_STANDARD.md), [Controls and touch standard](../../Guides/CONTROLS_AND_TOUCH_STANDARD.md), [script-app recipe](script-app.md), [golden results](../golden/RESULTS.md).

The checklists above describe work to perform for a product; they are not claims of completed device or interactive testing.
