
/* ==========================================
   ROYAL CRIMSON SMP
   Firebase Authentication System
   ========================================== */

// FIREBASE CONFIGURATION
const firebaseConfig = {
  apiKey: "AIzaSyCJO3ZaNIbPaUGcWNc188lMQu-vxmtJoBE",
  authDomain: "royal-crimson-smp-fca07.firebaseapp.com",
  projectId: "royal-crimson-smp-fca07",
  storageBucket: "royal-crimson-smp-fca07.firebasestorage.app",
  messagingSenderId: "808848347213",
  appId: "1:808848347213:web:ecaa27424b84750ae40c04",
  measurementId: "G-1KH5B89S3X"
};

// INITIALIZE FIREBASE
if (!firebase.apps.length) {
  firebase.initializeApp(firebaseConfig);
}

// INITIALIZE AUTHENTICATION
const auth = firebase.auth();
window.auth = auth;

// ==========================================
// ACCOUNT RESTRICTION CHECK
// ==========================================
// Checks the signed-in user's own restriction record.
// Firestore rules allow members to read only their own record.
async function getAccountRestrictionStatus(user) {
  if (!user) return { restricted: false };

  await firestoreReady;
  const snapshot = await db.collection("accountRestrictions").doc(user.uid).get();

  if (!snapshot.exists) return { restricted: false };

  const restriction = snapshot.data() || {};

  if (restriction.banned === true) {
    return { restricted: true, reason: "This account has been permanently restricted. Please contact the server administration team." };
  }

  const until = restriction.suspendedUntil;
  if (until && typeof until.toDate === "function" && until.toDate().getTime() > Date.now()) {
    return {
      restricted: true,
      reason: "This account is temporarily suspended until " + until.toDate().toLocaleString() + ". Please contact the server administration team if you have questions."
    };
  }

  return { restricted: false };
}

window.getAccountRestrictionStatus = getAccountRestrictionStatus;

// ==========================================
// FIRESTORE INITIALIZATION
// ==========================================

let db = null;

async function initializeFirestore() {
  if (typeof firebase.firestore !== "function") {
    console.warn("Firestore library missing. Loading it now...");

    await new Promise((resolve, reject) => {
      const script = document.createElement("script");

      script.src =
        "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js";

      script.onload = resolve;

      script.onerror = () => {
        reject(new Error("Unable to load Firebase Firestore."));
      };

      document.head.appendChild(script);
    });
  }

  if (typeof firebase.firestore !== "function") {
    throw new Error("Firebase Firestore is unavailable.");
  }

  db = firebase.firestore();
  window.db = db;

  console.log("Royal Crimson SMP Firestore connected!");

  return db;
}

const firestoreReady = initializeFirestore();

window.firebaseDbReady = firestoreReady;

// ==========================================
// CREATE MEMBER PROFILE
// ==========================================

async function saveMemberProfile(user, onStage) {
  if (!user || !user.emailVerified) {
    return;
  }

  const database = await firestoreReady;

  const profileRef = database
    .collection("memberProfiles")
    .doc(user.uid);

  if (typeof onStage === "function") {
    onStage("reading your member profile");
  }
  const profile = await profileRef.get();

  const profileUpdates = {
    email: user.email,
    emailVerified: true,
    lastSignInAt: firebase.firestore.FieldValue.serverTimestamp()
  };

  if (!profile.exists) {
    profileUpdates.createdAt =
      firebase.firestore.FieldValue.serverTimestamp();
    if (user.displayName) profileUpdates.username = user.displayName;
    if (typeof onStage === "function") {
      onStage("creating your member profile");
    }
    await profileRef.set(profileUpdates);
    console.log("Member profile created!");
  } else {
    // Keep registration date and member-selected profile details unchanged.
    if (typeof onStage === "function") {
      onStage("updating your member profile");
    }
    await profileRef.update(profileUpdates);
    console.log("Verified member profile refreshed!");
  }
}

// ==========================================
// UPDATE MEMBER PROFILE
// ==========================================

async function updateMemberLastSignIn(user) {
  if (!user || !user.emailVerified) {
    return;
  }

  const database = await firestoreReady;

  const profileRef = database
    .collection("memberProfiles")
    .doc(user.uid);

  const profile = await profileRef.get();

  if (profile.exists) {
    await profileRef.update({
      lastSignInAt: firebase.firestore.FieldValue.serverTimestamp()
    });
  }
}

// ==========================================
// MEMBER LOGIN
// ==========================================

const loginForm = document.getElementById("login-form");

if (loginForm) {
  loginForm.addEventListener("submit", async function(e) {
    e.preventDefault();

    const email =
      document.getElementById("email").value.trim();

    const password =
      document.getElementById("password").value;

    let loginStage = "checking your email and password";

    try {
      const credential =
        await auth.signInWithEmailAndPassword(email, password);

      const user = credential.user;

      loginStage = "refreshing your account information";
      await user.reload();

      await user.getIdTokenResult(true);

      const token = await user.getIdTokenResult();

      // CHECK ACCOUNT RESTRICTIONS BEFORE ANY DASHBOARD REDIRECT
      loginStage = "checking account restrictions";
      const restrictionStatus = await getAccountRestrictionStatus(user);
      if (restrictionStatus.restricted) {
        await auth.signOut();
        alert(restrictionStatus.reason);
        return;
      }

      // ADMINISTRATOR LOGIN
      if (token.claims.admin === true) {
        alert("Welcome back, Administrator!");

        window.location.href = "admin-dashboard.html";
        return;
      }

      // EMAIL VERIFICATION
      if (!user.emailVerified) {
        await auth.signOut();

        alert(
          "Email verification required!\n\n" +
          "Please verify your email before accessing the dashboard."
        );

        return;
      }

      // SAVE MEMBER PROFILE
      await saveMemberProfile(user, stage => {
        loginStage = stage;
      });
      loginStage = "updating your latest sign-in time";
      await updateMemberLastSignIn(user);

      alert("Welcome back to the Royal Crimson SMP!");

      window.location.href = "member-dashboard.html";

    } catch (error) {
      console.error("Login error:", error);

      alert(
        "Unable to sign in while " + loginStage + ":\n\n" +
        error.message +
        (error.code ? "\n\nFirebase error code: " + error.code : "")
      );
    }
  });
}

// ==========================================
// MEMBER REGISTRATION
// ==========================================

const signupForm = document.getElementById("signup-form");

if (signupForm) {
  signupForm.addEventListener("submit", async function(e) {
    e.preventDefault();

    const email =
      document.getElementById("new-email").value.trim();

    const password =
      document.getElementById("new-password").value;
    const username =
      document.getElementById("new-username").value.trim();
    const minecraftUsername =
      document.getElementById("new-minecraft-username").value.trim();

    if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) {
      alert("Choose a website username using 3–20 letters, numbers, or underscores.");
      return;
    }
    if (minecraftUsername.length > 32) {
      alert("Minecraft username must be 32 characters or fewer.");
      return;
    }

    try {
      const credential =
        await auth.createUserWithEmailAndPassword(email, password);

      await credential.user.updateProfile({ displayName: username });

      // Save the signup details now so they are retained while email verification is pending.
      const database = await firestoreReady;
      await database.collection("memberProfiles").doc(credential.user.uid).set({
        email: credential.user.email,
        emailVerified: false,
        username: username,
        minecraftUsername: minecraftUsername,
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        lastSignInAt: firebase.firestore.FieldValue.serverTimestamp()
      });

      const actionCodeSettings = {
        url: "https://jay555522.github.io/royal-crimson-smp/email-verified.html",
        handleCodeInApp: false
      };

      await credential.user.sendEmailVerification(
        actionCodeSettings
      );

      alert(
        "Welcome to the Royal Crimson SMP!\n\n" +
        "Your account has been created successfully.\n\n" +
        "A verification email has been sent to:\n" +
        email +
        "\n\nPlease check your inbox and verify your email.\n\n" +
        "With royal regards,\n" +
        "King Legoman1927"
      );

      signupForm.reset();

    } catch (error) {
      console.error("Registration error:", error);

      alert(
        "We couldn't create your account.\n\n" +
        error.message
      );
    }
  });
}

// ==========================================
// RESEND VERIFICATION EMAIL
// ==========================================

async function resendVerificationEmail() {
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;

  if (!email || !password) {
    alert("Please enter your email address and password in the Member Login section first.");
    return;
  }

  let user = auth.currentUser;
  let signedInHere = false;

  try {
    // If the member is not already signed in, verify their credentials first.
    if (!user) {
      const credential = await auth.signInWithEmailAndPassword(email, password);
      user = credential.user;
      signedInHere = true;
    }

    await user.reload();

    if (user.emailVerified) {
      alert("Your email is already verified. You can sign in normally.");
      return;
    }

    const actionCodeSettings = {
      url: "https://jay555522.github.io/royal-crimson-smp/email-verified.html",
      handleCodeInApp: false
    };

    await user.sendEmailVerification(actionCodeSettings);

    alert(
      "A new verification email has been sent to:\n" +
      email +
      "\n\nPlease check your inbox and Spam/Junk folder."
    );

  } catch (error) {
    console.error("Verification resend error:", error);

    let message = error.message;

    if (error.code === "auth/too-many-requests") {
      message = "Too many requests were made. Please wait a while before trying again.";
    } else if (error.code === "auth/wrong-password" ||
               error.code === "auth/invalid-credential") {
      message = "The email address or password is incorrect. Please check them and try again.";
    }

    alert("Unable to send verification email:\n\n" + message);

  } finally {
    // Only sign out if this function signed the member in.
    if (signedInHere) {
      try {
        await auth.signOut();
      } catch (signOutError) {
        console.error("Sign-out after resend failed:", signOutError);
      }
    }
  }
}

const resendVerificationButton =
  document.getElementById("resend-verification-button");

if (resendVerificationButton) {
  resendVerificationButton.addEventListener("click", resendVerificationEmail);
}

console.log("Royal Crimson SMP authentication is ready!");
