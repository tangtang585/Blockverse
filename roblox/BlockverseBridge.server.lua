-- Install this Script in ServerScriptService in every Roblox experience that opts into Blockverse.
-- Enable Allow HTTP Requests. Add a Roblox Secret named BLOCKVERSE_BRIDGE_TOKEN.
-- Set RUST_BASE_URL to the deployed Rust gateway URL before publishing.
local Players = game:GetService("Players")
local HttpService = game:GetService("HttpService")
local MessagingService = game:GetService("MessagingService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local RUST_BASE_URL = "https://YOUR-RUST-RENDER-SERVICE.onrender.com"
local CONTROL_TOPIC = "blockverse-control"
local ANNOUNCEMENT_EVENT = "BlockverseAnnouncement"
local HEARTBEAT_SECONDS = 60

local announcement = ReplicatedStorage:FindFirstChild(ANNOUNCEMENT_EVENT)
if not announcement then
    announcement = Instance.new("RemoteEvent")
    announcement.Name = ANNOUNCEMENT_EVENT
    announcement.Parent = ReplicatedStorage
end

local bridgeAuthorization
local secretOk, secretValue = pcall(function()
    return HttpService:GetSecret("BLOCKVERSE_BRIDGE_TOKEN"):AddPrefix("Bearer ")
end)
if secretOk then
    bridgeAuthorization = secretValue
else
    warn("[BlockverseBridge] Missing BLOCKVERSE_BRIDGE_TOKEN Roblox Secret.")
end

local function postEvent(payload)
    if not bridgeAuthorization then
        return false
    end

    local body = HttpService:JSONEncode(payload)
    for attempt = 1, 5 do
        local ok, response = pcall(function()
            return HttpService:RequestAsync({
                Url = RUST_BASE_URL .. "/api/bridge/roblox/events",
                Method = "POST",
                Headers = {
                    ["Content-Type"] = "application/json",
                    ["Authorization"] = bridgeAuthorization,
                },
                Body = body,
            })
        end)

        if ok and response.Success then
            return true
        end

        local reason = ok and ("HTTP " .. tostring(response.StatusCode)) or tostring(response)
        warn("[BlockverseBridge] Event delivery attempt " .. attempt .. " failed: " .. reason)
        if attempt < 5 then
            task.wait(math.min(2 ^ attempt, 20))
        end
    end
    return false
end

local function sendPlayerEvent(eventName, player)
    task.spawn(postEvent, {
        event = eventName,
        user_id = tostring(player.UserId),
        username = player.Name,
        place_id = tostring(game.PlaceId),
        job_id = tostring(game.JobId),
    })
end

local function sendServerEvent(eventName)
    task.spawn(postEvent, {
        event = eventName,
        user_id = "0",
        username = "server",
        place_id = tostring(game.PlaceId),
        job_id = tostring(game.JobId),
    })
end

local function onControlMessage(message)
    if typeof(message.Data) ~= "string" or #message.Data > 1000 then
        return
    end
    local ok, data = pcall(function()
        return HttpService:JSONDecode(message.Data)
    end)
    if not ok or typeof(data) ~= "table" then
        return
    end

    -- Only allow a bounded, harmless announcement. Never execute received code.
    if data.type == "announcement"
        and typeof(data.text) == "string"
        and #data.text > 0
        and #data.text <= 200 then
        announcement:FireAllClients(data.text)
    end
end

local function keepMessagingSubscriptionAlive()
    while true do
        local ok, result = pcall(function()
            return MessagingService:SubscribeAsync(CONTROL_TOPIC, onControlMessage)
        end)
        if ok then
            print("[BlockverseBridge] Subscribed to Roblox control topic.")
            -- Roblox owns the subscription lifetime; retry only if setup fails.
            return result
        end
        warn("[BlockverseBridge] MessagingService subscription failed:", result)
        task.wait(15)
    end
end

Players.PlayerAdded:Connect(function(player)
    sendPlayerEvent("player_joined", player)
end)
Players.PlayerRemoving:Connect(function(player)
    sendPlayerEvent("player_left", player)
end)

for _, player in Players:GetPlayers() do
    sendPlayerEvent("player_joined", player)
end

sendServerEvent("server_started")
task.spawn(function()
    while task.wait(HEARTBEAT_SECONDS) do
        sendServerEvent("server_heartbeat")
    end
end)

task.spawn(keepMessagingSubscriptionAlive)
game:BindToClose(function()
    postEvent({
        event = "server_stopped",
        user_id = "0",
        username = "server",
        place_id = tostring(game.PlaceId),
        job_id = tostring(game.JobId),
    })
end)

print("[BlockverseBridge] Roblox server bridge initialized for place " .. tostring(game.PlaceId))
