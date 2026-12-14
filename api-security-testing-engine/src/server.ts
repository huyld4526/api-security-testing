import "dotenv/config";
import app from "./app.js";

const PORT = Number(process.env.PORT || 3001);

app.listen(PORT, "127.0.0.1", () => {
  console.log(`Server is running at http://localhost:${PORT}`);
});
