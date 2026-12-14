-- Made by JxshTheory | Contact for support | Do not modify scripts
-- SISServer
local Players = game:GetService("Players")
local MarketplaceService = game:GetService("MarketplaceService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local AppRoot = ReplicatedStorage:WaitForChild("SouthwoodHillsSIS")
local AppConfig = require(AppRoot:WaitForChild("Shared"):WaitForChild("AppConfig"))
-- Auditing must never be allowed to prevent the SIS from starting. This also
-- keeps older installations working while AuditWebhookService is being added.
local AuditWebhookService = {
	Init = function() end,
	LogStaffAction = function() end,
	LogAcceptedGradeRequest = function() end,
}
local auditModule = script.Parent:FindFirstChild("AuditWebhookService")
if auditModule and auditModule:IsA("ModuleScript") then
	local auditOk, loadedAudit = pcall(require, auditModule)
	if auditOk and type(loadedAudit) == "table"
		and type(loadedAudit.Init) == "function"
		and type(loadedAudit.LogStaffAction) == "function" then
		AuditWebhookService = loadedAudit
	else
		warn("[SouthwoodHillsSIS] Audit logging disabled because AuditWebhookService failed to load:", loadedAudit)
	end
else
	warn("[SouthwoodHillsSIS] Audit logging disabled: AuditWebhookService ModuleScript was not found.")
end
local DisciplineService = require(script.Parent.DisciplineService)
local NameTagService = require(script.Parent.NameTagService)
local SecurityConfig = require(script.Parent.SecurityConfig)
local SISSettingsService = require(script.Parent.SISSettingsService)
local StudentRepository = require(script.Parent.StudentRepository)
local Whitelist = require(script.Parent.Whitelist)

-- Optional Ashton web mirror publisher. If the module is absent or
-- misconfigured, the existing Roblox SIS continues to operate normally.
local bridgePublisher = nil
local bridgeModule = script.Parent:FindFirstChild("RobloxBridgePublisher")
if bridgeModule and bridgeModule:IsA("ModuleScript") then
	local bridgeOk, bridgeResult = pcall(require, bridgeModule)
	if bridgeOk and type(bridgeResult) == "table" and type(bridgeResult.PublishSnapshot) == "function"
		and type(bridgeResult.PollCommands) == "function"
		and type(bridgeResult.ReportCommandResult) == "function" then
		bridgePublisher = bridgeResult
	else
		warn("[Ashton Bridge] Publisher module failed to load:", bridgeResult)
	end
end

local repository = StudentRepository.new()
AuditWebhookService.Init(SecurityConfig.DiscordAudit)
local startupTasks = 2
task.spawn(function()
	local ok, err = pcall(DisciplineService.Init)
	if not ok then warn("[SouthwoodHillsSIS] Discipline startup failed:", err) end
	startupTasks = startupTasks - 1
end)
task.spawn(function()
	local ok, err = pcall(SISSettingsService.Init)
	if not ok then warn("[SouthwoodHillsSIS] Settings startup failed:", err) end
	startupTasks = startupTasks - 1
end)
while startupTasks > 0 do task.wait() end
NameTagService.Init(repository)

local playerRoles = {}
local rateBuckets = {}
local teamConnections = {}
local joinStartedAt = {}
local cashLoops = {}
local cashAwardCounts = {}
local prepareState = {}
local accessDenied = {}

local existingRemotes = AppRoot:FindFirstChild("Remotes")
if existingRemotes then
	existingRemotes:Destroy()
end

local remotes = Instance.new("Folder")
remotes.Name = "Remotes"
remotes.Parent = AppRoot

local fetchRemote = Instance.new("RemoteFunction")
fetchRemote.Name = "Fetch"
fetchRemote.Parent = remotes

local mutateRemote = Instance.new("RemoteFunction")
mutateRemote.Name = "Mutate"
mutateRemote.Parent = remotes

local accessNoticeRemote = Instance.new("RemoteEvent")
accessNoticeRemote.Name = "AccessNotice"
accessNoticeRemote.Parent = remotes

local newMailRemote = Instance.new("RemoteEvent")
newMailRemote.Name = "NewMail"
newMailRemote.Parent = remotes

local function response(ok, data, message)
	return {
		ok = ok,
		data = data,
		message = message,
		serverTime = os.time(),
	}
end

local function sendAccessNotice(player, kind, message)
	pcall(function()
		accessNoticeRemote:FireClient(player, {
			kind = kind or "blacklist",
			message = message,
		})
	end)
end

local function markBlacklistedIfNeeded(player, notify)
	local message = Whitelist.IsBlacklisted(player)
	if not message then
		if accessDenied[player] and accessDenied[player].kind == "Blacklisted" then
			accessDenied[player] = nil
			prepareState[player] = nil
		end

		return false, nil
	end

	playerRoles[player] = nil
	player:SetAttribute("SISRole", nil)
	accessDenied[player] = {
		kind = "Blacklisted",
		message = message,
	}
	if notify then
		sendAccessNotice(player, "blacklist", message)
	end

	return true, message
end

local function refreshBlacklistedPlayers()
	for _, onlinePlayer in ipairs(Players:GetPlayers()) do
		markBlacklistedIfNeeded(onlinePlayer, false)
	end
end

local function isAllowedByRateLimit(player, kind)
	local now = os.clock()
	local limit = SecurityConfig.RemoteRateLimit
	local key = tostring(player.UserId)
	local bucket = rateBuckets[key]

	if not bucket or now - bucket.startedAt > limit.WindowSeconds then
		bucket = {
			startedAt = now,
			fetches = 0,
			mutations = 0,
		}
		rateBuckets[key] = bucket
	end

	if kind == "fetch" then
		bucket.fetches = bucket.fetches + 1
		return bucket.fetches <= limit.MaxFetches
	end

	bucket.mutations = bucket.mutations + 1
	return bucket.mutations <= limit.MaxMutations
end

local function shouldWaitForTeam(player)
	local teamAccess = SecurityConfig.TeamAccess
	if not teamAccess or not teamAccess.Enabled or player.Team then
		return false
	end

	local startedAt = joinStartedAt[player]
	if not startedAt then
		return false
	end

	return os.clock() - startedAt < (teamAccess.WaitForTeamSeconds or 0)
end

local function startCashLoop(player)
	if cashLoops[player] then
		return
	end

	cashLoops[player] = true
	cashAwardCounts[player] = cashAwardCounts[player] or 0

	task.spawn(function()
		while player.Parent == Players do
			task.wait(repository:GetPlaytimeAwardSeconds())

			if player.Parent ~= Players then
				break
			end

			local role = playerRoles[player]
			if role == "Student" then
				cashAwardCounts[player] = (cashAwardCounts[player] or 0) + 1
				repository:AwardPlaytimeCash(player, role, cashAwardCounts[player] % 3 == 0)
			end
		end

		cashLoops[player] = nil
	end)
end

local function preparePlayer(player, suppressKick)
	local teamName = player.Team and player.Team.Name or "NoTeam"
	local prepareKey = teamName .. ":" .. tostring(suppressKick == true)
	local lastPrepare = prepareState[player]
	local now = os.clock()

	if lastPrepare and lastPrepare.key == prepareKey and now - lastPrepare.at < 1.5 then
		return
	end

	prepareState[player] = {
		key = prepareKey,
		at = now,
	}

	local role, identityOrReason, denialKind = Whitelist.ResolvePlayer(player)

	if not role then
		playerRoles[player] = nil
		player:SetAttribute("SISRole", nil)
		accessDenied[player] = {
			kind = denialKind or "Unauthorized",
			message = identityOrReason,
		}

		if denialKind == "Blacklisted" then
			return
		end

		if SecurityConfig.KickUnlistedInLiveServers and not suppressKick then
			player:Kick(identityOrReason)
		end

		return
	end

	playerRoles[player] = role
	accessDenied[player] = nil
	player:SetAttribute("SISRole", role)

	local identityForLoad = identityOrReason
	if type(identityOrReason) == "table" then
		identityForLoad = {}

		for key, value in pairs(identityOrReason) do
			identityForLoad[key] = value
		end

		identityForLoad.sisRole = role
	end

	local ok, err = pcall(function()
		repository:LoadStudent(player, identityForLoad)
	end)

	if not ok then
		warn("[SouthwoodHillsSIS] Failed to load student record for", player.UserId, err)
		playerRoles[player] = nil
		player:SetAttribute("SISRole", nil)
		accessDenied[player] = {
			kind = "LoadFailed",
			message = "The SIS could not load your record. You may remain in game and try opening the SIS again shortly.",
		}
		return
	end

	DisciplineService.PlayerAdded(player, role)
	NameTagService.PlayerReady(player, role)
	startCashLoop(player)
end

local function onPlayerAdded(player)
	joinStartedAt[player] = os.clock()

	if teamConnections[player] then
		teamConnections[player]:Disconnect()
	end

	teamConnections[player] = player:GetPropertyChangedSignal("Team"):Connect(function()
		if player.Parent == Players then
			preparePlayer(player)
		end
	end)

	task.spawn(function()
		local waitSeconds = 0
		local teamAccess = SecurityConfig.TeamAccess
		if teamAccess and teamAccess.Enabled then
			waitSeconds = teamAccess.WaitForTeamSeconds or 0
		end

		local startedAt = os.clock()

		while player.Parent == Players and not player.Team and os.clock() - startedAt < waitSeconds do
			task.wait(0.25)
		end

		if player.Parent == Players then
			preparePlayer(player)
		end
	end)
end

Players.PlayerAdded:Connect(onPlayerAdded)

Players.PlayerRemoving:Connect(function(player)
	DisciplineService.PlayerRemoving(player)
	NameTagService.PlayerRemoving(player)
	repository:SaveStudent(player.UserId)
	playerRoles[player] = nil
	rateBuckets[tostring(player.UserId)] = nil
	joinStartedAt[player] = nil
	cashLoops[player] = nil
	cashAwardCounts[player] = nil
	prepareState[player] = nil
	accessDenied[player] = nil

	if teamConnections[player] then
		teamConnections[player]:Disconnect()
		teamConnections[player] = nil
	end
end)

for _, player in ipairs(Players:GetPlayers()) do
	onPlayerAdded(player)
end

MarketplaceService.ProcessReceipt = function(receiptInfo)
	local productId = tonumber(AppConfig.ISSBuyoutProductId) or 0
	if productId <= 0 or receiptInfo.ProductId ~= productId then
		return Enum.ProductPurchaseDecision.NotProcessedYet
	end
	local player = Players:GetPlayerByUserId(receiptInfo.PlayerId)
	if not player then
		return Enum.ProductPurchaseDecision.NotProcessedYet
	end
	-- Grant the purchased product once. If ISS already ended, the purchase is still consumed.
	DisciplineService.ProcessISSBuyout(player)
	return Enum.ProductPurchaseDecision.PurchaseGranted
end

fetchRemote.OnServerInvoke = function(player, route, payload)
	local shouldNotifyBlacklist = route == "Bootstrap" and type(payload) == "table" and payload.opening == true
	local isBlacklisted, blacklistMessage = markBlacklistedIfNeeded(player, shouldNotifyBlacklist)
	if isBlacklisted then
		return response(false, nil, blacklistMessage)
	end

	local role = playerRoles[player]
	if not role then
		preparePlayer(player, shouldWaitForTeam(player))
		role = playerRoles[player]
	end

	if not role then
		local denial = accessDenied[player]
		if denial and denial.kind == "Blacklisted" then
			if shouldNotifyBlacklist then
				sendAccessNotice(player, "blacklist", denial.message)
			end
			return response(false, nil, denial.message)
		end

		return response(false, nil, "You are not authorized to use Southwood Hills SIS.")
	end

	if not isAllowedByRateLimit(player, "fetch") then
		return response(false, nil, "Too many SIS requests. Please wait a moment.")
	end

	if route == "Bootstrap" then
		local data, err = repository:Bootstrap(player, role)
		return response(data ~= nil, data, err)
	end

	if route == "Page" then
		local pageId = type(payload) == "table" and payload.pageId or nil
		local effectiveRole = role
		if type(payload) == "table" and payload.studentView and SISSettingsService.CanManage(player) then
			effectiveRole = "Student"
		end

		local data, err = repository:GetPageData(player, pageId, effectiveRole)
		return response(data ~= nil, data, err)
	end

	return response(false, nil, "Unknown SIS fetch route.")
end

mutateRemote.OnServerInvoke = function(player, action, payload)
	local isBlacklisted, blacklistMessage = markBlacklistedIfNeeded(player, false)
	if isBlacklisted then
		return response(false, nil, blacklistMessage)
	end

	local role = playerRoles[player]
	if not role then
		preparePlayer(player, shouldWaitForTeam(player))
		role = playerRoles[player]
	end

	if not role then
		local denial = accessDenied[player]
		if denial and denial.kind == "Blacklisted" then
			return response(false, nil, denial.message)
		end

		return response(false, nil, "You are not authorized to use Southwood Hills SIS.")
	end

	if not isAllowedByRateLimit(player, "mutation") then
		return response(false, nil, "Too many SIS updates. Please wait a moment.")
	end

	if type(action) == "string" and string.sub(action, 1, 10) == "Discipline" then
		local data, err = DisciplineService.Mutate(player, role, action, payload)
		if data then
			AuditWebhookService.LogStaffAction(player, role, action, payload)
		end
		return response(data ~= nil, data, err)
	end

	if action == "GradebookLoadStudent" then
		if role ~= "Staff" and role ~= "Admin" then
			return response(false, nil, "Only Staff or School Leadership can open the gradebook.")
		end

		local username = type(payload) == "table" and payload.username or nil
		local data = repository:GetStaffGradebookPage(player, role, username)
		return response(data ~= nil, data, nil)
	end

	if action == "GradebookLoadGrade" then
		if role ~= "Staff" and role ~= "Admin" then
			return response(false, nil, "Only Staff or School Leadership can open the gradebook.")
		end

		local gradeLevel = type(payload) == "table" and payload.gradeLevel or nil
		local courseName = type(payload) == "table" and payload.courseName or nil
		local assignmentId = type(payload) == "table" and payload.assignmentId or nil
		local data = repository:GetGradebookSheetPage(player, gradeLevel, courseName, assignmentId, role)
		return response(data ~= nil, data, nil)
	end

	if action == "GradebookCreateAssignment" then
		local data, err = repository:CreateGradebookAssignment(player, role, payload)
		return response(data ~= nil, data, err)
	end

	if action == "GradebookPostScores" then
		local data, err = repository:PostGradebookSheetScores(player, role, payload)
		return response(data ~= nil, data, err)
	end

	if action == "GradebookAddCourse" then
		local data, err = repository:AddGradebookCourse(player, role, payload)
		return response(data ~= nil, data, err)
	end

	if action == "GradebookAddAssignment" then
		local data, err = repository:AddGradebookAssignment(player, role, payload)
		return response(data ~= nil, data, err)
	end

	if action == "AttendanceLoadGrade" then
		if role ~= "Staff" and role ~= "Admin" then
			return response(false, nil, "Only Staff or School Leadership can open attendance.")
		end

		local gradeLevel = type(payload) == "table" and payload.gradeLevel or nil
		local data = repository:GetStaffAttendancePage(player, gradeLevel)
		return response(data ~= nil, data, nil)
	end

	if action == "AttendanceSubmitSheet" then
		local data, err = repository:SubmitAttendanceSheet(player, role, payload)
		return response(data ~= nil, data, err)
	end

	if action == "AccountingLoadStudent" then
		local data, err = repository:LoadAccountingStudent(player, role, payload)
		return response(data ~= nil, data, err)
	end

	if action == "AccountingAssignCharge" then
		local data, err = repository:AssignAccountingCharge(player, role, payload)
		return response(data ~= nil, data, err)
	end

	if action == "AccountingRecordPayment" then
		local data, err = repository:RecordAccountingPayment(player, role, payload)
		return response(data ~= nil, data, err)
	end

	if action == "AccountingWaiveFee" then
		local data, err = repository:WaiveAccountingFee(player, role, payload)
		return response(data ~= nil, data, err)
	end

	if action == "AccountingPayFromWallet" then
		local data, err = repository:PayAccountingFromWallet(player, role, payload)
		return response(data ~= nil, data, err)
	end

	if action == "UpdateProfileSettings" then
		local data, err = repository:UpdateProfileSettings(player, role, payload)
		if data then
			NameTagService.Refresh(player)
		end

		return response(data ~= nil, data, err)
	end

	if action == "SubmitGradeRequest" then
		local effectiveRole = role
		if type(payload) == "table" and payload.studentView == true and SISSettingsService.CanManage(player) then
			effectiveRole = "Student"
		end
		local data, err = repository:SubmitGradeRequest(player, effectiveRole, payload)
		return response(data ~= nil, data, err)
	end

	if action == "DeleteGradeRequest" then
		local data, err = repository:DeleteGradeRequest(player, role, payload)
		return response(data ~= nil, data, err)
	end

	if action == "DecideGradeRequest" then
		local data, err, decision = repository:DecideGradeRequest(player, role, payload)
		if data and decision then
			local student = Players:GetPlayerByUserId(tonumber(decision.userId) or 0)
			if student then
				newMailRemote:FireClient(student, { count = 1 })
			end
			if decision.decision == "Accepted" and type(AuditWebhookService.LogAcceptedGradeRequest) == "function" then
				AuditWebhookService.LogAcceptedGradeRequest(player, role, decision)
			end
		end
		return response(data ~= nil, data, err)
	end

	if action == "UpdateSISSettings" then
		local data, err = SISSettingsService.Update(player, payload)
		if data then
			refreshBlacklistedPlayers()
		end

		return response(data ~= nil, data, err)
	end

	if action == "SetGradeRequestsEnabled" then
		local enabled = type(payload) == "table" and payload.enabled or nil
		local data, err = SISSettingsService.SetGradeRequestsEnabled(player, enabled)
		return response(data ~= nil, data, err)
	end

	if action == "UpdateSupportPlan" then
		local data, err = repository:UpdateSupportPlan(player, role, payload)
		return response(data ~= nil, data, err)
	end

	if action == "SearchSupportStudent" then
		local data, err = repository:SearchSupportStudent(player, role, payload)
		return response(data ~= nil, data, err)
	end

	if action == "CounselorMeetingSubmit" then
		local data, err = repository:SubmitCounselorMeetingRequest(player, role, payload)
		return response(data ~= nil, data, err)
	end

	if action == "CounselorMeetingUpdate" then
		local data, err = repository:UpdateCounselorMeetingRequest(player, role, payload)
		return response(data ~= nil, data, err)
	end

	if action == "ResetSISSystem" then
		local data, err = SISSettingsService.ResetSystem(player, function()
			local summary, repositoryErr = repository:ResetAllSystemData()
			if not summary then
				return nil, repositoryErr or "Student data reset failed."
			end
			local disciplineSummary, disciplineErr = DisciplineService.ResetAllSystemData()
			if not disciplineSummary then
				return nil, disciplineErr
			end

			for key, value in pairs(disciplineSummary) do
				summary[key] = value
			end

			return summary
		end)

		if data then
			AuditWebhookService.LogStaffAction(player, role, action, payload)
		end
		return response(data ~= nil, data, err)
	end

	if action == "SendMail" then
		local data, err, deliveredUserIds = repository:SendMail(player, role, payload)
		if data and type(deliveredUserIds) == "table" then
			for _, userId in ipairs(deliveredUserIds) do
				local recipient = Players:GetPlayerByUserId(tonumber(userId) or 0)
				if recipient then
					newMailRemote:FireClient(recipient, { count = 1 })
				end
			end
		end
		return response(data ~= nil, data, err)
	end

	if action == "MarkMailRead" then
		local data, err = repository:MarkMailRead(player, role, payload)
		return response(data ~= nil, data, err)
	end

	if action == "DeleteMail" then
		local data, err = repository:DeleteMail(player, role, payload)
		return response(data ~= nil, data, err)
	end

	return response(false, nil, "Unknown SIS update action.")
end

-- Classroom is intentionally booted after every core SIS handler is connected.
-- It has its own remotes and protected require, so it can fail without breaking SIS.
local existingClassroomRemotes = AppRoot:FindFirstChild("ClassroomRemotes")
if existingClassroomRemotes then existingClassroomRemotes:Destroy() end
local classroomRemotes = Instance.new("Folder")
classroomRemotes.Name = "ClassroomRemotes"
classroomRemotes.Parent = AppRoot
local classroomFetch = Instance.new("RemoteFunction")
classroomFetch.Name = "Fetch"
classroomFetch.Parent = classroomRemotes
local classroomMutate = Instance.new("RemoteFunction")
classroomMutate.Name = "Mutate"
classroomMutate.Parent = classroomRemotes

local classroomService = nil
local classroomStartupError = "Classroom is still starting."

local function classroomRole(player)
	local blacklisted, message = markBlacklistedIfNeeded(player, false)
	if blacklisted then return nil, message end
	local role = playerRoles[player]
	if not role then
		preparePlayer(player, shouldWaitForTeam(player))
		role = playerRoles[player]
	end
	return role, role and nil or "You are not authorized to use Westlake Classroom."
end

classroomFetch.OnServerInvoke = function(player, payload)
	local role, roleError = classroomRole(player)
	if not role then return response(false, nil, roleError) end
	if not isAllowedByRateLimit(player, "fetch") then return response(false, nil, "Too many requests. Please wait a moment.") end
	if not classroomService then return response(false, nil, classroomStartupError) end
	local ok, data = pcall(function() return classroomService:GetBootstrap(player, role, payload) end)
	if not ok then warn("[Southwood Classroom] Fetch failed:", data); return response(false, nil, "Classroom could not load. The SIS is still available.") end
	return response(true, data, nil)
end

classroomMutate.OnServerInvoke = function(player, action, payload)
	local role, roleError = classroomRole(player)
	if not role then return response(false, nil, roleError) end
	if not isAllowedByRateLimit(player, "mutation") then return response(false, nil, "Too many updates. Please wait a moment.") end
	if not classroomService then return response(false, nil, classroomStartupError) end
	local ok, data, err = pcall(function() return classroomService:Mutate(player, role, action, payload) end)
	if not ok then warn("[Southwood Classroom] Update failed:", data); return response(false, nil, "That Classroom update failed safely.") end
	return response(data ~= nil, data, err)
end

task.spawn(function()
	local moduleScript = script.Parent:FindFirstChild("ClassroomService")
	if not moduleScript or not moduleScript:IsA("ModuleScript") then
		classroomStartupError = "ClassroomService is not installed. The SIS remains available."
		warn("[Southwood Classroom] ClassroomService ModuleScript was not found.")
		return
	end
	local requireOk, serviceModule = pcall(require, moduleScript)
	if not requireOk or type(serviceModule) ~= "table" or type(serviceModule.new) ~= "function" then
		classroomStartupError = "ClassroomService could not start. The SIS remains available."
		warn("[Southwood Classroom] Module failed to load:", serviceModule)
		return
	end
	local startOk, service = pcall(serviceModule.new, repository, SecurityConfig, SISSettingsService)
	if not startOk then
		classroomStartupError = "Classroom data could not start. The SIS remains available."
		warn("[Southwood Classroom] Service failed to start:", service)
		return
	end
	classroomService = service
	classroomStartupError = nil
end)

-- Ashton web mirror: publish known student grades/attendance and online team-filtered
-- classroom data. This never writes student records back from the mirror.
local function bridgeIsoDate(value)
	value = tostring(value or "")
	if value:match("^%d%d%d%d%-%d%d%-%d%d$") then return value end
	local monthText, dayText, yearText = value:match("^(%a+)%s+(%d+),%s+(%d%d%d%d)$")
	if not monthText then return nil end
	local months = { Jan="01", Feb="02", Mar="03", Apr="04", May="05", Jun="06", Jul="07", Aug="08", Sep="09", Oct="10", Nov="11", Dec="12" }
	local month = months[monthText]
	if not month then return nil end
	return string.format("%s-%s-%02d", yearText, month, tonumber(dayText))
end

local function publishAshtonSnapshot()
	if not bridgePublisher or not classroomService then return end
	local snapshot = { source = "SouthwoodHillsSIS2", enrollments = {}, assignments = {}, grades = {}, attendance = {} }
	local onlinePlayers = {}
	for _, onlinePlayer in ipairs(Players:GetPlayers()) do onlinePlayers[onlinePlayer.UserId] = onlinePlayer end
	-- The repository hydrates its known-student cache from the SIS DataStore index.
	-- This includes previously known offline students, not just the current server roster.
	local allRecords = repository:_allStudentRecords()
	for _, record in ipairs(allRecords) do
		local robloxUserId = tonumber(record.userId)
		if robloxUserId then
			local player = onlinePlayers[robloxUserId]
			if player then
				local role = playerRoles[player]
				local okClass, classData = pcall(function()
					return classroomService:GetBootstrap(player, role, {})
				end)
				if okClass and type(classData) == "table" then
					for _, classroom in ipairs(classData.classes or {}) do
						local classId = tostring(classroom.id or classroom.classId or classroom.name or "class")
						table.insert(snapshot.enrollments, {
							roblox_user_id = robloxUserId,
							source_record_id = "student:" .. tostring(robloxUserId) .. ":class:" .. classId,
							course_name = classroom.courseName or classroom.name or "",
							teacher_name = classroom.teacherName or classroom.ownerUsername or "",
							period = classroom.period or "",
							room = classroom.room or "",
							term = record.activeTerm or "",
						})
						for _, assignment in ipairs(classroom.assignments or {}) do
							local assignmentId = tostring(assignment.id or assignment.title or "assignment")
							local submission = assignment.mySubmission
							table.insert(snapshot.assignments, {
								roblox_user_id = robloxUserId,
								source_record_id = "student:" .. tostring(robloxUserId) .. ":class-assignment:" .. classId .. ":" .. assignmentId,
								course_name = classroom.courseName or classroom.name or "",
								title = assignment.title or "",
								description = assignment.instructions or "",
								due_at = assignment.dueAt,
								status = submission and submission.status or "assigned",
							})
						end
					end
				end
			end

			for _, course in ipairs((record.grades and record.grades.courses) or {}) do
				for _, grade in ipairs(course.assignments or {}) do
					if tonumber(grade.score) and tonumber(grade.maxScore) then
						table.insert(snapshot.grades, {
							roblox_user_id = robloxUserId,
							source_record_id = "student:" .. tostring(robloxUserId) .. ":sis-grade:" .. tostring(course.name or "course") .. ":" .. tostring(grade.id or grade.title or #snapshot.grades + 1),
							course_name = course.name or "",
							assignment_title = grade.title or grade.name or "Grade",
							score = tonumber(grade.score),
							possible = tonumber(grade.maxScore),
							letter_grade = tostring(grade.letterGrade or ""),
						})
					end
				end
			end

			for index, event in ipairs((record.attendance and record.attendance.events) or {}) do
				local schoolDate = bridgeIsoDate(event.date)
				if schoolDate then
					local code = tostring(event.code or "")
					local status = code == "AU" and "Absent" or code == "TD" and "Tardy" or code == "ED" and "Early Dismissal" or code == "OT" and "Other" or tostring(event.type or "Present")
					table.insert(snapshot.attendance, {
						roblox_user_id = robloxUserId,
						source_record_id = "student:" .. tostring(robloxUserId) .. ":attendance:" .. schoolDate .. ":" .. tostring(event.id or index),
						school_date = schoolDate,
						status = status,
						course_name = event.courseName or "",
						notes = event.notes or event.reason or "",
					})
				end
			end
		end
	end

	local ok, result = bridgePublisher.PublishSnapshot(snapshot)
	if not ok then
		warn("[Ashton Bridge] Sync was not completed:", result)
	else
		print("[Ashton Bridge] Student SIS mirror sync completed.")
	end
end

local function processAshtonWebCommand(command)
	if type(command) ~= "table" then return end
	local commandId = tostring(command.id or "")
	local targetUserId = tonumber(command.roblox_user_id)
	local target = targetUserId and Players:GetPlayerByUserId(targetUserId) or nil
	if not target then
		bridgePublisher.ReportCommandResult(commandId, false, nil, "The linked staff Roblox account must be online in the school game to apply this change.")
		return
	end
	local role = playerRoles[target]
	if role ~= "Staff" and role ~= "Admin" then
		bridgePublisher.ReportCommandResult(commandId, false, nil, "The linked Roblox account is not currently authorized as Staff or Admin in the game.")
		return
	end
	local payload = type(command.payload) == "table" and command.payload or {}
	if command.action == "AttendanceSubmitSheet" then
		if type(payload.attendance) ~= "table" then
			bridgePublisher.ReportCommandResult(commandId, false, nil, "Attendance roster data is missing or invalid.")
			return
		end
		local roster = repository:_studentRecordsForGrade(tonumber(payload.gradeLevel), true)
		for _, studentRecord in ipairs(roster or {}) do
			local studentId = tostring(studentRecord.userId or "")
			if payload.attendance[studentId] == nil then
				bridgePublisher.ReportCommandResult(commandId, false, nil, "Attendance was not submitted because the sheet did not include every active student in the selected grade.")
				return
			end
		end
	end
	-- Reuse the existing RemoteFunction handler directly on the server. This
	-- preserves the complete in-game role, blacklist, rate-limit, and action checks.
	local ok, result = pcall(function()
		return mutateRemote.OnServerInvoke(target, tostring(command.action or ""), payload)
	end)
	if not ok then
		bridgePublisher.ReportCommandResult(commandId, false, nil, tostring(result))
		return
	end
	local succeeded = type(result) == "table" and result.ok == true
	local message = type(result) == "table" and result.message or "Roblox SIS rejected the requested action."

	if succeeded then
		pcall(function() AuditWebhookService.LogStaffAction(target, role, "Website:" .. tostring(command.action), payload) end)
		bridgePublisher.ReportCommandResult(commandId, true, { message = "Roblox SIS saved the requested change." }, nil)
	else
		bridgePublisher.ReportCommandResult(commandId, false, nil, tostring(message or "Roblox SIS rejected the requested change."))
	end
end

if bridgePublisher then
	task.spawn(function()
		while true do
			task.wait(300)
			local ok, err = pcall(publishAshtonSnapshot)
			if not ok then warn("[Ashton Bridge] Snapshot failed safely:", err) end
		end
	end)
	task.spawn(function()
		while true do
			task.wait(15)
			local ok, result, pollError = pcall(function() return bridgePublisher.PollCommands() end)
			if ok and type(result) == "table" and type(result.commands) == "table" then
				for _, command in ipairs(result.commands) do
					local commandOk, commandErr = pcall(processAshtonWebCommand, command)
					if not commandOk then warn("[Ashton Bridge] Website command failed safely:", commandErr) end
				end
			else
				warn("[Ashton Bridge] Command polling failed:", pollError or result)
			end
		end
	end)
end

