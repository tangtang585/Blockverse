-- Place this Script in ServerScriptService in your Roblox experience.
-- Enable Allow HTTP Requests and create a Roblox Secret named BLOCKVERSE_BRIDGE_TOKEN.
-- Replace the URL with the deployed Blockverse Rust service URL.
local Players = game:GetService("Players")
local HttpService = game:GetService("HttpService")
local MessagingService = game:GetService("MessagingService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local RUST_BASE_URL = "https://YOUR-RUST-RENDER-SERVICE.onrender.com"
local CONTROL_TOPIC = "blockverse-control"
local ANNOUNCEMENT_EVENT = "BlockverseAnnouncement"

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

local function sendPlayerEvent(eventName, player)
    if not bridgeAuthorization then
        return
    end

    local payload = {
        event = eventName,
        user_id = tostring(player.UserId),
        username = player.Name,
        place_id = tostring(game.PlaceId),
        job_id = tostring(game.JobId),
    }

    local ok, response = pcall(function()
        return HttpService:RequestAsync({
            Url = RUST_BASE_URL .. "/api/bridge/roblox/events",
            Method = "POST",
            Headers = {
                ["Content-Type"] = "application/json",
                ["Authorization"] = bridgeAuthorization,
            },
            Body = HttpService:JSONEncode(payload),
        })
    end)

    if not ok then
        warn("[BlockverseBridge] Could not send player event:", response)
    elseif not response.Success then
        warn("[BlockverseBridge] Rust bridge rejected player event:", response.StatusCode)
    end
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

    -- Deliberately allow only harmless, explicitly supported control messages.
    if data.type == "announcement"
        and typeof(data.text) == "string"
        and #data.text > 200 then
        return
    end

    if data.type == "announcement" and typeof(data.text) == "string" then
        announcement:FireAllClients(data.text)
    end
end

local subscribeOk, subscribeResult = pcall(function()
    return MessagingService:SubscribeAsync(CONTROL_TOPIC, onControlMessage)
end)

if not subscribeOk then
    warn("[BlockverseBridge] MessagingService subscription failed:", subscribeResult)
end

Players.PlayerAdded:Connect(function(player)
    sendPlayerEvent("player_joined", player)
end)

Players.PlayerRemoving:Connect(function(player)
    sendPlayerEvent("player_left", player)
end)

for _, player in Players:GetPlayers() do
    task.spawn(sendPlayerEvent, "player_joined", player)
end

print("[BlockverseBridge] Roblox-to-Rust bridge initialized.")
