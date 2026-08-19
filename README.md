# Pizza Hub Phantom Fixer 9000
A simple WebUI to fix the Pizza Hub Phantom changing the NFC data.
## Requirements
- NFC Tools by wakedev
- Deno
- An OpenCamp account
- curl
## Setup
- Copy the `.env.example` and set the `OPENCAMP_COOKIE` to the Cookie header on OpenCamp
- Run `deno run --env-file --allow-net --allow-read --allow-env --allow-run main.ts`
- Open the URL in the console
## Usage
- Click scan and scan the NFC tag to add it into the list
- Click Copy Link to copy the fixed link
- Click the checkbox to mark as fixed
- After copying the link use NFC Tools to write it onto the tag
## Todo
- [ ] Fix Delete Data not deleting the data server side thus making even client side data deletion impossible
- [ ] Add auth to protect against the pizza hub phantom
- [ ] Add Docker based containerization