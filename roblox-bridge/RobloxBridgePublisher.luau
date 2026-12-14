-- Ashton SIS bridge publisher for SouthwoodHillsSIS2 (student mirror + staff command queue).
-- Place as a ModuleScript under the existing server-only SIS scripts.
-- Call PublishSnapshot(snapshot) only from server code after the existing SIS
-- services have authorized and normalized the records. Never call from a LocalScript.

local HttpService = game:GetService("HttpService")
local Publisher = {}

local BASE_URL = "https://YOUR-ASHTON-DOMAIN"
local ENDPOINT = BASE_URL .. "/api/roblox-sync"
local SECRET_NAME = "ASHTON_ROBLOX_BRIDGE_TOKEN"
local MAX_PER_KIND = 500

local function getToken()
	local ok, secret = pcall(function()
		return HttpService:GetSecret(SECRET_NAME)
	end)
	if not ok or not secret then
		return nil, "Roblox Secret '" .. SECRET_NAME .. "' is not configured."
	end
	return secret
end

local function arrayLength(value)
	return type(value) == "table" and #value or 0
end

local function arraySlice(value, first, last)
	local out = {}
	if type(value) ~= "table" then return out end
	for index = first, math.min(last, #value) do
		if type(value[index]) == "table" then table.insert(out, value[index]) end
	end
	return out
end

function Publisher.PublishSnapshot(snapshot)
	if type(snapshot) ~= "table" then return false, "Snapshot must be a table." end
	local totals = { enrollments = 0, assignments = 0, grades = 0, attendance = 0, skipped = 0 }
	local batchCount = math.max(1,
		math.ceil(arrayLength(snapshot.enrollments) / MAX_PER_KIND),
		math.ceil(arrayLength(snapshot.assignments) / MAX_PER_KIND),
		math.ceil(arrayLength(snapshot.grades) / MAX_PER_KIND),
		math.ceil(arrayLength(snapshot.attendance) / MAX_PER_KIND))
	local token, tokenError = getToken()
	if not token then return false, tokenError end
	for batch = 1, batchCount do
		local first = (batch - 1) * MAX_PER_KIND + 1
		local last = batch * MAX_PER_KIND
		local payload = {
			source = "SouthwoodHillsSIS2",
			enrollments = arraySlice(snapshot.enrollments, first, last),
			assignments = arraySlice(snapshot.assignments, first, last),
			grades = arraySlice(snapshot.grades, first, last),
			attendance = arraySlice(snapshot.attendance, first, last),
		}
		local ok, response = pcall(function()
			return HttpService:RequestAsync({
				Url = ENDPOINT, Method = "POST",
				Headers = { ["Content-Type"] = "application/json", ["Authorization"] = token:AddPrefix("Bearer ") },
				Body = HttpService:JSONEncode(payload),
			})
		end)
		if not ok then return false, tostring(response) end
		if not response.Success then return false, "Bridge returned HTTP " .. tostring(response.StatusCode) end
		local decodedOk, decoded = pcall(function() return HttpService:JSONDecode(response.Body) end)
		if not decodedOk or decoded.ok ~= true then return false, "Bridge did not confirm batch " .. tostring(batch) end
		for key, count in pairs(decoded.counts or {}) do
			if totals[key] ~= nil then totals[key] = totals[key] + (tonumber(count) or 0) end
		end
	end
	return true, totals
end

local function requestJson(path, method, body)
	local token, tokenError = getToken()
	if not token then return nil, tokenError end
	local ok, response = pcall(function()
		return HttpService:RequestAsync({
			Url = BASE_URL .. path,
			Method = method,
			Headers = {
				["Content-Type"] = "application/json",
				["Authorization"] = token:AddPrefix("Bearer "),
			},
			Body = body and HttpService:JSONEncode(body) or nil,
		})
	end)
	if not ok then return nil, tostring(response) end
	if not response.Success then return nil, "Bridge returned HTTP " .. tostring(response.StatusCode) end
	local decodedOk, decoded = pcall(function() return HttpService:JSONDecode(response.Body) end)
	if not decodedOk then return nil, "Bridge returned invalid JSON." end
	return decoded, nil
end

function Publisher.PollCommands()
	return requestJson("/api/roblox-command-poll", "GET", nil)
end

function Publisher.ReportCommandResult(commandId, ok, result, err)
	return requestJson("/api/roblox-command-result", "POST", {
		id = tostring(commandId), ok = ok == true, result = result,
		error = tostring(err or ""),
	})
end

return Publisher
