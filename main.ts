import { Hono } from "hono";
import { serveStatic, upgradeWebSocket } from "hono/deno";

const app = new Hono();

async function getUserID(tagID: string): Promise<string | null> {
  const cookie = Deno.env.get("OPENCAMP_COOKIE")?.trim() ?? "";
  const url = `https://opencamp.lstme.sk/id/${tagID.toUpperCase()}`;

  const args = [
  "--url", url,
  "-i",
  "-H", "accept: text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
  "-H", "accept-language: en;q=0.5",
  "-b", cookie,
  "-H", "priority: u=0, i",
  "-H", 'sec-ch-ua: "Chromium";v="152", "Not?A_Brand";v="24", "Brave";v="152"',
  "-H", "sec-ch-ua-mobile: ?0",
  "-H", 'sec-ch-ua-platform: "Windows"',
  "-H", "sec-fetch-dest: document",
  "-H", "sec-fetch-mode: navigate",
  "-H", "sec-fetch-site: none",
  "-H", "sec-fetch-user: ?1",
  "-H", "sec-gpc: 1",
  "-H", "upgrade-insecure-requests: 1",
  "-H", "user-agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Safari/537.36"
];

const command = new Deno.Command("curl", { args });

  const { stdout } = await command.output();
  const outputStr = new TextDecoder().decode(stdout);

  // Extract Location header
  const lines = outputStr.split(/\r?\n/);
  const locationLine = lines.find((line) => line.toLowerCase().startsWith("location:"));

  if (!locationLine) {
    console.log("No Location header found. Response was:\n", outputStr);
    return null;
  }

  const location = locationLine.split(/:\s(.+)/)[1]?.trim();
  if (!location) return null;

  const redirectURL = new URL(location, url);

  if (!redirectURL.pathname.startsWith("/people/")) {
    return null;
  }

  return redirectURL.pathname.split("/").pop() ?? null;
}

async function getUserInfo(userID: string) {
  const query = `
  query Person($id: ID!) {
    attendance(id: $id) {
      ...Attendance
      coins
      wallet_id
      room {
        id
        name
        __typename
      }
      __typename
    }
  }

  fragment Attendance on AttendanceInterface {
    id
    room {
      id
      name
      __typename
    }
    user {
      id
      full_name
      gender_symbol
      age
      display_name
      search_name
      avatar {
        ...Avatar
        __typename
      }
      __typename
    }
    workgroup {
      id
      name
      __typename
    }
    __typename
  }

  fragment Avatar on Avatar {
    id
    icon_url
    medium_url
    thumb_url
    __typename
  }
`;

  const res = await fetch("https://opencamp.lstme.sk/graphql", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Origin": "https://opencamp.lstme.sk",

      // If authentication uses a cookie:
      "Cookie": Deno.env.get("OPENCAMP_COOKIE") ?? "",
    },
    body: JSON.stringify({
      operationName: "Person",
      variables: {
        id: userID,
      },
      query,
    }),
  });

  const result = await res.json();

  return result;
}

app.post("/api/getData", async (c) => {
  const body = await c.req.json();
  const userID = await getUserID(body.tagID);
  if(!userID) {
    return c.json({
        type: "error",
        msg: "error, userID couldnt be fetched"
    })
  }
  console.log(userID)
  const userInfo = await getUserInfo(userID)
  if(!userInfo) {
    return c.json({
        type: "error",
        msg: "error, user info couldnt be fetched"
    })
  }

  console.log(userInfo)

  return c.json(userInfo)
  
});

// --- Server-Side RAM Storage ---
let counterList: any[] = [];
let tagIDObjects: Record<string, string> = {};

// Track active WebSocket connections
const clients = new Set<any>();

function broadcast(data: any) {
  const message = JSON.stringify(data);
  for (const client of clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  }
}

// WebSocket Route
app.get(
  "/ws",
  upgradeWebSocket((c) => {
    return {
      onOpen(event, ws) {
        clients.add(ws);
        ws.send(JSON.stringify({
          type: "INIT_STATE",
          counterList,
          tagIDObjects
        }));
      },
      onMessage(event, ws) {
        try {
          let messageText = "";
          if (typeof event.data === "string") {
            messageText = event.data;
          } else if (event.data instanceof ArrayBuffer) {
            messageText = new TextDecoder().decode(event.data);
          } else {
            return;
          }

          const msg = JSON.parse(messageText);
          
          if (msg.type === "TOGGLE_CHECK") {
            const person = counterList.find(e => e.id === msg.id);
            if (person) {
              person.checked = msg.checked;
              broadcast({
                type: "UPDATE_CHECK",
                id: msg.id,
                checked: msg.checked
              });
            }
          }
        } catch (err) {
          console.error("WS message error:", err);
        }
      },
      onClose(event, ws) {
        clients.delete(ws);
      },
    };
  })
);

app.post("/api/synccontent", async c => {
  const body = await c.req.json()
  broadcast({
    type: "INIT_STATE",
    counterList: body.counterList,
    tagIDObjects: body.tagIDObjects
  })
  counterList = body.counterList
  tagIDObjects = body.tagIDObjects

  return c.json({ success: true });
})

app.use(
  "/*",
  serveStatic({
    root: "./client",
    rewriteRequestPath: (path) => path.replace(/^\/client/, ""),
  }),
);

Deno.serve(app.fetch);
