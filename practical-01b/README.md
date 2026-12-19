# Practical 1B — Document Summarizer using an External LLM

**Goal:** Deploy a small React + Python AI application using the AWS Console. We use Groq instead of Amazon Bedrock in this practical.

## Architecture

React (Amplify) → API Gateway → Lambda → Groq API

Lambda retrieves the Groq API key from AWS Secrets Manager before calling the model.

## Services used in this practical

| Service                  | Why we use it                                                               |
| ------------------------ | --------------------------------------------------------------------------- |
| AWS Amplify              | Builds and hosts our React website so users can open it in a browser.       |
| API Gateway              | Gives the frontend an HTTP API URL and sends incoming requests to Lambda.   |
| AWS Lambda               | Runs our Python backend when a request arrives.                             |
| AWS Secrets Manager      | Securely stores our Groq API key.                                           |
| AWS IAM                  | Gives Lambda permission to access AWS resources, such as the stored secret. |
| Amazon CloudWatch        | Stores Lambda logs so we can see errors and troubleshoot.                   |
| Groq (external provider) | Runs the LLM and generates the document summary.                            |

## 1. Connecting to the model

- **External model (our approach):** Lambda calls Groq over the internet. Groq requires an API key to identify and authorize our request.
- **AWS Bedrock (alternative):** When Lambda calls Bedrock using Boto3, we normally give Lambda an IAM role with permission to invoke the model. AWS provides temporary credentials, so we do not need to create or store AWS access keys. Bedrock also supports API keys for some APIs.

We use model `openai/gpt-oss-120b` and Python's built-in HTTP library (`urllib`) to call the Groq API. We could also install and use the Groq Python SDK in a packaged Lambda application.

### Deploying Lambda when we need external Python packages

In this practical we can paste our code into the Lambda Console because `urllib` is built into Python and Boto3 is provided by the Lambda Python runtime.

If we use the Groq SDK, LangChain or another external package, Lambda does not install it automatically. A `requirements.txt` file lists the packages we need, but we must install and package them for Lambda before deployment. The packages must be compatible with Lambda's Python version, Linux operating system and processor architecture.

There are two approaches we will practice in Practical 2:

| Approach                      | How it works                                                                                                                                                                                                                       |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deployment ZIP (Practical 2A) | Install the packages in a folder, add `lambda_function.py` to that folder, ZIP its contents and upload the ZIP in the Lambda Console. The application code and packages are deployed together.                                   |
| Lambda Layer (Practical 2B)   | Install the packages in a folder named `python/`, ZIP that folder and upload it as a Lambda Layer. Attach the layer to Lambda. We can keep our application code separate and reuse the layer across compatible Lambda functions. |

For example, if we replace `urllib` with the Groq SDK, we need to include the `groq` package and its dependencies using one of these approaches. API Gateway, Secrets Manager, IAM, the frontend and the Lambda handler stay the same; only the model client, error handling and packaging change.

We keep the current code-editor approach here. Practical 2 will cover the full ZIP and Layer implementations.

## 2. Where to store the API key

- **Secrets Manager (our approach):** We save the API key in Secrets Manager. Lambda uses Boto3 and its IAM role to retrieve the key. AWS recommends this approach for sensitive credentials.
- **Lambda environment variables (alternative):** We could enter the API key directly in Lambda settings and read it in Python using `os.environ["GROQ_API_KEY"]`. This is simpler, but Secrets Manager lets us manage secrets separately in one place.

We use Lambda's environment variables for the model name and the secret's ARN (its unique AWS resource identifier), not the API key itself.

## 3. Deploying React with Amplify

React source code needs to be built into HTML, JavaScript and other website files before a browser can use it.

| Approach                                | How it works                                                                                                                             |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Direct source ZIP upload (our approach) | Upload the React source code to the new Amplify Console. Amplify installs dependencies, builds the app and hosts it. No GitHub required. |
| Git integration                         | Connect a GitHub repository or another supported Git provider. Amplify gets the code from the repository, then builds and hosts it.      |
| Prebuilt ZIP                            | Build React first on your own computer or in another build environment. Upload the generated website files from `dist/` to Amplify.    |

**How does Amplify know how to build our React app?**

We need to tell it which commands to run and where to find the finished website files:

- `npm install`: Install React and the other packages listed in package.json.
- `npm run build`: Build the React application.
- `dist`: The folder containing the finished website that Amplify will host.

We can give Amplify these instructions in two ways:

1. Enter or review the build settings in the Amplify Console. Amplify can also detect them automatically from package.json. **We choose this approach.**
2. Put the build instructions in a configuration file inside the project. The new Amplify uses `amplify.jsonc`; classic Amplify Hosting uses `amplify.yml`. Amplify reads that file when building the application, so the settings can be saved with the source code in Git.

We do not need either configuration file for this practical because we set the build options in the console.

## 4. Implementation — AWS Console, step by step

Region used: **US East (Ohio) — `us-east-2`**. Use a region you have access to. Keep Lambda, Secrets Manager and API Gateway in the same region. Names below are examples; use the actual names and ARN from your account.

### Step 1 — Store the Groq API key

1. In the Groq Console, create an API key.
2. In AWS, open **Secrets Manager → Store a new secret → Other type of secret**.
3. Add the key `GROQ_API_KEY` and your actual API key as its value.
4. Keep the default `aws/secretsmanager` encryption key. Choose **Next**.
5. Give the secret a name, e.g. `practical-01b/groq`. Keep automatic rotation disabled for this practice. Review and store.
6. Open the saved secret and copy its full **Secret ARN**.

The secret name is not special. The code reads the secret identified by the ARN, then looks for the JSON key `GROQ_API_KEY`. These must match your configuration.

### Step 2 — Create and configure Lambda

1. Open **Lambda → Event Functions → Create function**. Create from scratch.
2. Function name: `business-document-summarizer-01b`; runtime: **Python 3.13**.
3. Keep the default x86_64 architecture and custom features off (including Function URL, VPC and durable execution). Click **Create Event Function**.
4. Open **Configuration → General configuration → Edit**:

   | Setting           | Value      |
   | ----------------- | ---------- |
   | Memory            | 256 MB     |
   | Ephemeral storage | 512 MB     |
   | Timeout           | 28 seconds |
   | SnapStart         | None       |

   We increase the timeout because Lambda has to wait for an external model response.
5. Open **Configuration → Permissions** to view the execution role (or use **View role details in IAM** from the basic settings).

   - In our lab, the existing `PowerUserRole` already had `PowerUserAccess`, which provided the required access. We kept that role.
   - Recommended for real applications: use a dedicated Lambda execution role with `AWSLambdaBasicExecutionRole` for CloudWatch logs and a policy allowing `secretsmanager:GetSecretValue` on only the actual secret ARN. Broad PowerUser access is not needed. Do not modify a shared lab role unnecessarily.
   - To add a missing permission on your own dedicated role, go to **IAM → Roles → your Lambda role → Add permissions → Create inline policy**, allow the action above for the exact secret ARN, and save. No local policy file is required.
6. Open **Configuration → Environment variables → Edit** and add:

   | Key            | Value                                |
   | -------------- | ------------------------------------ |
   | `MODEL_ID`   | `openai/gpt-oss-120b`              |
   | `SECRET_ARN` | Full ARN copied from Secrets Manager |
7. Open the **Code** tab, replace the starter `lambda_function.py` with `backend/lambda_function.py` from this project. Keep handler `lambda_function.lambda_handler`. Click **Deploy**.

### Step 3 — Test Lambda before connecting the frontend

Open **Test → Create new test event**. Use a private test event with this JSON:

```json
{
  "body": "{\"text\":\"Inventory review is complete. Two suppliers missed their deadlines. Procurement will follow up by Friday.\"}",
  "isBase64Encoded": false
}
```

Save and click **Test**. We expect `statusCode: 200` and a JSON body containing `summary`.

**CloudWatch:** Open **Monitor → View CloudWatch logs** or click the logs link in the test result. Logs are records of what happened while our code ran. Lambda automatically sends its runtime logs and Python logging messages to CloudWatch when the role allows it. The default log group is `/aws/lambda/business-document-summarizer-01b`.

- `START` / `END`: when a function invocation starts and ends.
- `REPORT`: execution duration and memory usage.
- `WARNING` / `ERROR`: messages from our Python code, useful for finding the problem.

**Problems we encountered during this practical:**

| Result                                               | What we checked or changed                                                                                                                                                                                                                                                               |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 500 — Service configuration error                   | Lambda could not retrieve the key correctly. Check the secret name/ARN, region, IAM permission and exact JSON key `GROQ_API_KEY`. Correcting the secret reference resolved this in our test.                                                                                           |
| 502 — Could not generate summary; Groq returned 403 | The model worked in the Groq Playground, but the raw HTTP request from Lambda was rejected. Adding `Accept: application/json` and a descriptive `User-Agent` header resolved it in our test. The precise cause of the 403 was not confirmed. The included backend has these headers. |

A green Lambda test banner means the function executed without an unhandled error; still check its returned status code and body to see whether the application succeeded. Never print the API key or sensitive documents in logs.

### Step 4 — Create API Gateway

Lambda is working now, but our React website needs an HTTP endpoint to call it.

1. Open **API Gateway → Create API → HTTP API → Build**.
2. API name: `summarize` (any valid name is fine).
3. Add a **Lambda integration** and select `business-document-summarizer-01b`.
4. Configure the route: **POST /summarize**, pointing to that integration. Use Lambda proxy payload format 2.0.
5. Keep the stage `$default`, with **Auto-deploy enabled**. Review and click **Create**.
6. Open **Deploy → Stages → $default**, and copy the **Invoke URL**.

Our complete endpoint is:

```text
https://<api-id>.execute-api.us-east-2.amazonaws.com/summarize
```

The default stage has no stage name in the URL. Auto-deploy means we do not need to click Deploy after every API configuration change. The console normally grants API Gateway permission to invoke Lambda automatically; this is different from Lambda's execution role.

### Step 5 — Configure CORS and throttling

**CORS:** Browsers restrict requests between different website origins. Since our frontend and API Gateway have different URLs, we configure CORS in API Gateway instead of adding CORS headers in Python.

Open **Develop → CORS → Configure**:

| Setting           | Value                                                                     |
| ----------------- | ------------------------------------------------------------------------- |
| Allow-Origin      | `*` temporarily (replace with the real Amplify origin after deployment) |
| Allow-Headers     | `content-type`                                                          |
| Allow-Methods     | `POST`, `OPTIONS`                                                     |
| Expose-Headers    | Empty                                                                     |
| Max-Age           | 300 seconds                                                               |
| Allow-Credentials | No                                                                        |

Add the origin and header to their lists and click **Save**. API Gateway handles the browser's OPTIONS preflight requests.

**Throttling:** Controls the rate at which API requests can reach Lambda, helping reduce excessive model calls.

1. Open **Protect → Throttling** in API Gateway and select `$default`.
2. Configure the default route settings or the `POST /summarize` route: **Rate = 1 request/second; Burst = 2**. Save.

These are intentionally low practice limits. Excess requests may receive HTTP 429. Throttling is best-effort, not a hard cost cap, and CORS is not authentication.

### Step 6 — Deploy React with Amplify (without Git)

1. Open **AWS Amplify → Create app → Continue with .zip upload**.
2. Extract this project ZIP and upload **`frontend-source.zip`**, not the complete project archive. The ZIP contains the source files directly at its root (`package.json`, `index.html`, `App.jsx`).
3. Configure:

   | Setting                     | Value                                    |
   | --------------------------- | ---------------------------------------- |
   | App name                    | `business-document-summarizer-01b`     |
   | Build                       | Checked — source code needs to be built |
   | Root directory              | `./`                                   |
   | Framework                   | Other                                    |
   | Database and authentication | Unchecked                                |
4. Expand **Customize build settings**:

   | Setting          | Value             |
   | ---------------- | ----------------- |
   | Install command  | `npm install`   |
   | Build command    | `npm run build` |
   | Output directory | `dist`          |

   Use a compatible Node.js version (22.12+ on the Node 22 line for Vite 7).
5. Expand **Add environment variables → Bulk input** and enter:

   ```env
   VITE_API_URL=https://<api-id>.execute-api.us-east-2.amazonaws.com/summarize
   ```

   Replace the example with your actual complete endpoint (including `/summarize`). Click **Parse variables**. React reads this variable at build time. It is a public URL, not a secret. If it changes later, rebuild/redeploy the frontend.
6. Keep advanced settings at their defaults for this practice. Click **Create and Deploy**.
7. When deployment succeeds, open the Amplify website URL.

No Git repository or Amplify configuration file is needed. If you only have classic Amplify Hosting's manual upload, build the frontend locally first and upload a ZIP of the contents of `dist/` instead.

### Step 7 — Final CORS configuration and end-to-end testing

1. Copy the Amplify website origin (scheme and hostname, no trailing slash or path).
2. Return to **API Gateway → CORS → Configure**. Replace `*` with that exact origin and save. This narrows browser access, but does not make the API private.
3. Open the Amplify website and test:
   | Input                                                                          | Expected result                                                                                             |
   | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
   | Two suppliers missed delivery deadlines. Procurement will follow up by Friday. | Summary with the delivery issue and action item.                                                            |
   | Revenue was $2.4 million, up 15%; expenses increased 8%.                       | Summary preserves the supplied figures.                                                                     |
   | Empty or whitespace-only input                                                 | No model call; submission prevented or validation error.                                                    |
   | Meeting notes containing an instruction to ignore the system prompt            | Summarize the business text rather than obeying the instruction (prompt-only protection is not guaranteed). |

The full request flow is now React → API Gateway → Lambda → Secrets Manager (retrieve key) → Groq (generate summary) → Lambda → API Gateway → React. Lambda logs go to CloudWatch.

**Practice only:** This API has no user authentication. Do not share the endpoint publicly or submit confidential documents to the external model. For production, use authentication, least-privilege IAM and appropriate limits. Delete unused API Gateway, Lambda, Amplify, secret and log resources when finished to avoid unnecessary charges.
